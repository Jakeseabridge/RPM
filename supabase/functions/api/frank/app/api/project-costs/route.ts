import { and, desc, eq } from "drizzle-orm";
import { getD1, getDb } from "../../../db/index.ts";
import { projectCosts, projects } from "../../../db/schema.ts";
import { requireProjectAccess } from "../../../lib/server-auth.ts";

const COST_TYPES = ["Material", "Subcontractor Bid", "Credit"];
const COST_STATUSES = ["Committed", "Paid", "Applied"];
let projectCostsReady:Promise<void>|null=null;

async function ensureProjectCostsTable(){
  if(projectCostsReady)return projectCostsReady;
  projectCostsReady=(async()=>{
    const d1=await getD1();
    await d1.batch([
      d1.prepare(`CREATE TABLE IF NOT EXISTS project_costs (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL,
        cost_type TEXT NOT NULL,
        trade TEXT NOT NULL DEFAULT '',
        vendor TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL,
        amount REAL NOT NULL,
        cost_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Committed',
        contract_applied INTEGER NOT NULL DEFAULT 0,
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`),
      d1.prepare("CREATE INDEX IF NOT EXISTS project_costs_project_idx ON project_costs (project_id, cost_date)"),
      d1.prepare("CREATE INDEX IF NOT EXISTS project_costs_type_idx ON project_costs (project_id, cost_type)"),
    ]);
    const info=await d1.prepare("PRAGMA table_info(project_costs)").all();
    const columns=new Set(((info.results??[]) as unknown as Array<{name:string}>).map(column=>column.name));
    if(!columns.has("contract_applied"))await d1.prepare("ALTER TABLE project_costs ADD COLUMN contract_applied INTEGER NOT NULL DEFAULT 0").run();
  })().catch(error=>{projectCostsReady=null;throw error});
  return projectCostsReady;
}

async function reconcileCustomerCredits(projectId:string){
  const d1=await getD1();
  const unapplied=await d1.prepare("SELECT COALESCE(SUM(ABS(amount)), 0) AS total FROM project_costs WHERE project_id = ? AND cost_type = 'Credit' AND contract_applied = 0").bind(projectId).first<{total:number}>();
  const total=Number(unapplied?.total)||0;if(!total)return;
  await d1.batch([
    d1.prepare("UPDATE projects SET replacement_cost = MAX(0, replacement_cost - ?) WHERE id = ?").bind(total,projectId),
    d1.prepare("UPDATE project_costs SET contract_applied = 1 WHERE project_id = ? AND cost_type = 'Credit' AND contract_applied = 0").bind(projectId),
  ]);
}


export async function GET(request:Request){
  try{
    await ensureProjectCostsTable();
    const projectId=new URL(request.url).searchParams.get("projectId")?.trim()||"";
    if(!projectId)return Response.json({error:"Project id is required"},{status:400});
    const access=await requireProjectAccess(projectId);
    if(access.error)return access.error;
    await reconcileCustomerCredits(projectId);
    const db=await getDb();
    const costs=await db.select().from(projectCosts).where(eq(projectCosts.projectId,projectId)).orderBy(desc(projectCosts.costDate),desc(projectCosts.createdAt));
    const [updatedProject]=await db.select().from(projects).where(eq(projects.id,projectId)).limit(1);
    return Response.json({costs,project:updatedProject});
  }catch(error){
    return Response.json({error:error instanceof Error?error.message:"Unable to load project costs"},{status:500});
  }
}

export async function POST(request:Request){
  try{
    await ensureProjectCostsTable();
    const body=await request.json() as {projectId?:string;costType?:string;trade?:string;vendor?:string;description?:string;amount?:number;costDate?:string;status?:string};
    const projectId=body.projectId?.trim()||"";
    if(!projectId)return Response.json({error:"Project id is required"},{status:400});
    const access=await requireProjectAccess(projectId);
    if(access.error)return access.error;
    const costType=COST_TYPES.includes(body.costType||"")?body.costType!:"";
    if(!costType)return Response.json({error:"Choose a cost type"},{status:400});
    const description=body.description?.trim().slice(0,240)||"";
    if(!description)return Response.json({error:"Enter a cost description"},{status:400});
    const rawAmount=Math.abs(Number(body.amount)||0);
    if(rawAmount<=0||rawAmount>10_000_000)return Response.json({error:"Enter a valid amount up to $10,000,000"},{status:400});
    const amount=costType==="Credit"?-rawAmount:rawAmount;
    const costDate=/^\d{4}-\d{2}-\d{2}$/.test(body.costDate||"")?body.costDate!:new Date().toISOString().slice(0,10);
    const requestedStatus=COST_STATUSES.includes(body.status||"")?body.status!:"Committed";
    const status=costType==="Credit"?"Applied":requestedStatus==="Applied"?"Committed":requestedStatus;
    const db=await getDb();const d1=await getD1();const id=crypto.randomUUID();
    const statements=[d1.prepare(`INSERT INTO project_costs
      (id, project_id, cost_type, trade, vendor, description, amount, cost_date, status, contract_applied, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id,projectId,costType,body.trade?.trim().slice(0,100)||"",body.vendor?.trim().slice(0,140)||"",description,amount,costDate,status,costType==="Credit"?1:0,access.email!)];
    if(costType==="Credit")statements.push(d1.prepare("UPDATE projects SET replacement_cost = MAX(0, replacement_cost - ?) WHERE id = ?").bind(rawAmount,projectId));
    await d1.batch(statements);
    const [cost]=await db.select().from(projectCosts).where(eq(projectCosts.id,id)).limit(1);const [updatedProject]=await db.select().from(projects).where(eq(projects.id,projectId)).limit(1);
    return Response.json({cost,project:updatedProject},{status:201});
  }catch(error){
    return Response.json({error:error instanceof Error?error.message:"Unable to add project cost"},{status:500});
  }
}

export async function DELETE(request:Request){
  try{
    await ensureProjectCostsTable();
    const body=await request.json() as {id?:string;projectId?:string};
    if(!body.id||!body.projectId)return Response.json({error:"Cost and project ids are required"},{status:400});
    const access=await requireProjectAccess(body.projectId);
    if(access.error)return access.error;
    const db=await getDb();
    const [existing]=await db.select().from(projectCosts).where(and(eq(projectCosts.id,body.id),eq(projectCosts.projectId,body.projectId))).limit(1);
    if(!existing)return Response.json({error:"Cost entry not found"},{status:404});
    const d1=await getD1();const statements=[d1.prepare("DELETE FROM project_costs WHERE id = ? AND project_id = ?").bind(body.id,body.projectId)];
    if(existing.costType==="Credit"&&existing.contractApplied)statements.unshift(d1.prepare("UPDATE projects SET replacement_cost = replacement_cost + ? WHERE id = ?").bind(Math.abs(existing.amount),body.projectId));
    await d1.batch(statements);const [updatedProject]=await db.select().from(projects).where(eq(projects.id,body.projectId)).limit(1);
    return Response.json({deleted:body.id,project:updatedProject});
  }catch(error){
    return Response.json({error:error instanceof Error?error.message:"Unable to delete project cost"},{status:500});
  }
}
