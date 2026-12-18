import { asc, eq } from "drizzle-orm";
import { getD1, getDb } from "../../../db/index.ts";
import { projects, tasks } from "../../../db/schema.ts";
import { requireProjectAccess } from "../../../lib/server-auth.ts";
import { classifyTrade } from "../../../lib/trades.ts";

const tradeMap:Record<string,string>={
  FCW:"Flooring",FCV:"Flooring",FNC:"Finish Carpentry",PNT:"Painting",DRY:"Drywall",DOR:"Doors",
  APP:"Appliances",CON:"Contents",PLM:"Plumbing",CAB:"Cabinetry",FNH:"Finish Hardware",DMO:"Demolition",
  WTR:"Mitigation",ELE:"Electrical",HVC:"HVAC",INS:"Insulation",RFG:"Roofing",SDG:"Siding",WDS:"Windows",
  CTR:"Countertops",CLN:"Cleaning",FRM:"Framing",MAS:"Masonry",
};
const TRADE_SEQUENCE=[
  /demol|mitig|content|removal|tear.?out/i,/structur|foundation|concrete|masonry|steel|beam/i,
  /roof|siding|stucco|exterior|window/i,/fram|lumber|sheathing/i,
  /rough.?in|plumbing rough|hvac rough|electrical rough/i,/^inspection|rough inspection/i,/insulat/i,/drywall|gypsum/i,
  /prime|paint/i,/tile/i,/cabinet/i,/counter/i,/finish carp|trim|millwork|baseboard|interior door/i,
  /floor|carpet|vinyl|wood/i,/finish$|plumbing finish|electrical finish|hvac finish/i,/appliance/i,/touch.?up|punch/i,/final inspection/i,/clean/i,
];
let scopeReady:Promise<void>|null=null;

type ImportItem={
  sourceLineItem?:number;room?:string;category?:string;trade?:string;description?:string;quantity?:number;unit?:string;
  unitPrice?:number;tax?:number;overheadProfit?:number;total?:number;depreciation?:number;actualCashValue?:number;
};

async function ensureScopeSchema(){
  if(scopeReady)return scopeReady;
  scopeReady=(async()=>{
    const d1=await getD1();
    const taskInfo=await d1.prepare("PRAGMA table_info(tasks)").all();
    const columns=new Set(((taskInfo.results??[]) as unknown as Array<{name:string}>).map(column=>column.name));
    if(!columns.has("source_document_id"))await d1.prepare("ALTER TABLE tasks ADD COLUMN source_document_id TEXT NOT NULL DEFAULT ''").run();
    if(!columns.has("source_type"))await d1.prepare("ALTER TABLE tasks ADD COLUMN source_type TEXT NOT NULL DEFAULT 'Estimate'").run();
    await d1.batch([
      d1.prepare(`CREATE TABLE IF NOT EXISTS scope_imports (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL,
        document_id TEXT NOT NULL UNIQUE,
        import_type TEXT NOT NULL,
        replacement_cost REAL NOT NULL DEFAULT 0,
        actual_cash_value REAL NOT NULL DEFAULT 0,
        item_count INTEGER NOT NULL DEFAULT 0,
        imported_by TEXT NOT NULL,
        imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
      )`),
      d1.prepare("CREATE INDEX IF NOT EXISTS scope_imports_project_idx ON scope_imports (project_id, import_type)"),
      d1.prepare(`CREATE TABLE IF NOT EXISTS project_milestones (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL,
        trade TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        target_date TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Not Started',
        notes TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`),
      d1.prepare("CREATE INDEX IF NOT EXISTS project_milestones_project_idx ON project_milestones (project_id, sort_order)"),
      d1.prepare(`CREATE TABLE IF NOT EXISTS project_costs (
        id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL, cost_type TEXT NOT NULL,
        trade TEXT NOT NULL DEFAULT '', vendor TEXT NOT NULL DEFAULT '', description TEXT NOT NULL,
        amount REAL NOT NULL, cost_date TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Committed',
        contract_applied INTEGER NOT NULL DEFAULT 0, created_by TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`),
    ]);
  })().catch(error=>{scopeReady=null;throw error});
  return scopeReady;
}

function plannedDate(start:string,offset:number){
  const date=new Date(`${start}T12:00:00Z`);
  while(date.getUTCDay()===0||date.getUTCDay()===6)date.setUTCDate(date.getUTCDate()+1);
  let workdays=0;
  while(workdays<offset){date.setUTCDate(date.getUTCDate()+1);if(date.getUTCDay()!==0&&date.getUTCDay()!==6)workdays+=1}
  return date.toISOString().slice(0,10);
}
function tradeRank(trade:string){const rank=TRADE_SEQUENCE.findIndex(pattern=>pattern.test(trade));return rank<0?TRADE_SEQUENCE.length:rank}
function tradeDuration(trade:string,count:number){const base=/drywall/i.test(trade)?4:/fram|roof|paint|cabinet|floor/i.test(trade)?3:/plumb|electric|hvac|insulat|door|window|finish carp|counter/i.test(trade)?2:1;return Math.min(6,Math.max(base,Math.ceil(count/18)))}
function buildTradePlan(items:Array<{trade:string;description?:string}>,targetStart:string){
  const counts=new Map<string,number>();const searchText=new Map<string,string>();for(const item of items){counts.set(item.trade,(counts.get(item.trade)??0)+1);searchText.set(item.trade,`${searchText.get(item.trade)||item.trade} ${item.description||""}`)}
  const ordered=[...counts.keys()].sort((a,b)=>tradeRank(searchText.get(a)||a)-tradeRank(searchText.get(b)||b)||a.localeCompare(b));
  const plan=new Map<string,{start:string;finish:string;order:number}>();let cursor=0;
  ordered.forEach((trade,index)=>{const duration=tradeDuration(trade,counts.get(trade)??1);plan.set(trade,{start:plannedDate(targetStart,cursor),finish:plannedDate(targetStart,cursor+duration-1),order:index+1});cursor+=duration});
  return plan;
}

function taskInsertStatements(d1:Awaited<ReturnType<typeof getD1>>,rows:Array<Array<string|number>>){
  const statements=[];const columns="id, project_id, source_document_id, source_type, source_line_item, room, trade, description, quantity, unit, unit_price, tax, overhead_profit, budget, depreciation, actual_cash_value, status, priority, assigned_to, planned_start, planned_finish, updated_by, updated_at";
  for(let index=0;index<rows.length;index+=4){
    const chunk=rows.slice(index,index+4);
    const placeholders=chunk.map(()=>`(${Array(23).fill("?").join(", ")})`).join(", ");
    statements.push(d1.prepare(`INSERT INTO tasks (${columns}) VALUES ${placeholders}`).bind(...chunk.flat()));
  }
  return statements;
}

export async function POST(request:Request){
  try{
    await ensureScopeSchema();
    const body=await request.json() as {
      projectId?:string;documentId?:string;importType?:"Estimate"|"Change Order";items?:ImportItem[];
      replacementCost?:number;actualCashValue?:number;measurements?:Record<string,number>;
    };
    if(!body.projectId||!body.documentId||!["Estimate","Change Order"].includes(body.importType||"")){
      return Response.json({error:"Project, source document, and import type are required"},{status:400});
    }
    const access=await requireProjectAccess(body.projectId);if(access.error)return access.error;
    const importType=body.importType!;
    const items=(body.items??[]).filter(item=>item.description?.trim());
    if(!items.length)return Response.json({error:"No Xactimate scope items were recognized in this PDF"},{status:400});
    if(items.length>1000)return Response.json({error:"This estimate contains more than 1,000 scope items"},{status:400});
    const d1=await getD1();const db=await getDb();
    const project=await d1.prepare(`SELECT id, target_start AS targetStart, replacement_cost AS replacementCost,
      actual_cash_value AS actualCashValue, measurements FROM projects WHERE id = ?`).bind(body.projectId).first<{id:string;targetStart:string;replacementCost:number;actualCashValue:number;measurements:string}>();
    if(!project)return Response.json({error:"Project not found"},{status:404});
    const document=await d1.prepare("SELECT id, project_id AS projectId FROM documents WHERE id = ?").bind(body.documentId).first<{id:string;projectId:string}>();
    if(!document||document.projectId!==body.projectId)return Response.json({error:"Source document does not belong to this project"},{status:400});
    const existingImport=await d1.prepare("SELECT id FROM scope_imports WHERE document_id = ?").bind(body.documentId).first<{id:string}>();
    if(existingImport){
      const [currentProject]=await db.select().from(projects).where(eq(projects.id,body.projectId)).limit(1);
      const currentTasks=await db.select().from(tasks).where(eq(tasks.projectId,body.projectId)).orderBy(asc(tasks.plannedStart),asc(tasks.id));
      return Response.json({project:currentProject,tasks:currentTasks,imported:false,message:"This document was already included in project scope"});
    }
    const normalized=items.map((item,index)=>{const category=item.category?.trim()||"GEN";const trade=classifyTrade(category,item.trade,item.description||"");return {item,index,trade}});
    const replacementCost=Number(body.replacementCost)||normalized.reduce((sum,row)=>sum+(Number(row.item.total)||0),0);
    const actualCashValue=Number(body.actualCashValue)||replacementCost;
    const retainedTrades=importType==="Estimate"
      ?await d1.prepare("SELECT trade FROM tasks WHERE project_id = ? AND source_type = 'Change Order'").bind(body.projectId).all()
      :await d1.prepare("SELECT trade FROM tasks WHERE project_id = ?").bind(body.projectId).all();
    const plan=buildTradePlan([
      ...((retainedTrades.results??[]) as unknown as Array<{trade:string}>),
      ...normalized.map(row=>({trade:row.trade,description:row.item.description})),
    ],project.targetStart);
    const ledger=await d1.prepare(`SELECT
      COALESCE(SUM(CASE WHEN import_type = 'Estimate' THEN replacement_cost ELSE 0 END), 0) AS estimateRcv,
      COALESCE(SUM(CASE WHEN import_type = 'Estimate' THEN actual_cash_value ELSE 0 END), 0) AS estimateAcv,
      COALESCE(SUM(CASE WHEN import_type = 'Change Order' THEN replacement_cost ELSE 0 END), 0) AS changeRcv,
      COALESCE(SUM(CASE WHEN import_type = 'Change Order' THEN actual_cash_value ELSE 0 END), 0) AS changeAcv
      FROM scope_imports WHERE project_id = ?`).bind(body.projectId).first<{estimateRcv:number;estimateAcv:number;changeRcv:number;changeAcv:number}>();
    const creditRow=await d1.prepare("SELECT COALESCE(SUM(ABS(amount)), 0) AS total FROM project_costs WHERE project_id = ? AND cost_type = 'Credit'").bind(body.projectId).first<{total:number}>();
    const customerCredits=Number(creditRow?.total)||0;
    const existingChangeRcv=Number(ledger?.changeRcv)||0;const existingChangeAcv=Number(ledger?.changeAcv)||0;
    const baseRcv=Number(ledger?.estimateRcv)||Math.max(0,Number(project.replacementCost)+customerCredits-existingChangeRcv);
    const baseAcv=Number(ledger?.estimateAcv)||Math.max(0,Number(project.actualCashValue)-existingChangeAcv);
    const newProjectRcv=Math.max(0,(importType==="Estimate"?replacementCost+existingChangeRcv:baseRcv+existingChangeRcv+replacementCost)-customerCredits);
    const newProjectAcv=importType==="Estimate"?actualCashValue+existingChangeAcv:baseAcv+existingChangeAcv+actualCashValue;
    const token=body.documentId.replace(/-/g,"").slice(0,10);const sourceCode=importType==="Estimate"?"EST":"CO";
    const taskRows=normalized.map(({item,index,trade})=>{
      const schedule=plan.get(trade)!;
      return [
        `${body.projectId}-${sourceCode}-${token}-${String(index+1).padStart(3,"0")}`,body.projectId!,body.documentId!,importType,
        Number(item.sourceLineItem)||index+1,item.room?.trim()||"Imported scope",trade,item.description!.trim(),Number(item.quantity)||0,item.unit?.trim()||"",
        Number(item.unitPrice)||0,Number(item.tax)||0,Number(item.overheadProfit)||0,Number(item.total)||0,Number(item.depreciation)||0,
        Number(item.actualCashValue)||Number(item.total)||0,"Not Started",(Number(item.total)||0)>=500?"High":"Normal","",schedule.start,schedule.finish,
        access.email,new Date().toISOString(),
      ] as Array<string|number>;
    });
    const core=[];
    if(importType==="Estimate"){
      core.push(d1.prepare("DELETE FROM tasks WHERE project_id = ? AND source_type = 'Estimate'").bind(body.projectId));
      core.push(d1.prepare("DELETE FROM scope_imports WHERE project_id = ? AND import_type = 'Estimate'").bind(body.projectId));
    }
    core.push(d1.prepare("UPDATE projects SET replacement_cost = ?, actual_cash_value = ?, measurements = ? WHERE id = ?").bind(
      newProjectRcv,newProjectAcv,importType==="Estimate"?JSON.stringify(body.measurements??{}):project.measurements,body.projectId
    ));
    core.push(d1.prepare(`INSERT INTO scope_imports
      (id, project_id, document_id, import_type, replacement_cost, actual_cash_value, item_count, imported_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(
        crypto.randomUUID(),body.projectId,body.documentId,importType,replacementCost,actualCashValue,normalized.length,access.email
      ));
    core.push(...taskInsertStatements(d1,taskRows));
    await d1.batch(core);
    const existingMilestones=await d1.prepare("SELECT trade FROM project_milestones WHERE project_id = ? AND trade <> ''").bind(body.projectId).all();
    const milestoneTrades=new Set(((existingMilestones.results??[]) as unknown as Array<{trade:string}>).map(row=>row.trade));
    const scheduleStatements=[];
    if(importType==="Estimate"){
      for(const trade of milestoneTrades)if(!plan.has(trade))scheduleStatements.push(
        d1.prepare("DELETE FROM project_milestones WHERE project_id = ? AND trade = ?").bind(body.projectId,trade)
      );
    }
    for(const [trade,schedule] of plan){
      scheduleStatements.push(d1.prepare("UPDATE tasks SET planned_start = ?, planned_finish = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ? AND trade = ?").bind(schedule.start,schedule.finish,body.projectId,trade));
      if(milestoneTrades.has(trade)){
        scheduleStatements.push(d1.prepare("UPDATE project_milestones SET target_date = ?, sort_order = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ? AND trade = ?").bind(schedule.finish,schedule.order,body.projectId,trade));
      }else{
        const count=normalized.filter(row=>row.trade===trade).length||1;
        scheduleStatements.push(d1.prepare(`INSERT INTO project_milestones
          (id, project_id, trade, title, target_date, status, notes, sort_order)
          VALUES (?, ?, ?, ?, ?, 'Not Started', ?, ?)`).bind(
            crypto.randomUUID(),body.projectId,trade,`${trade} complete`,schedule.finish,`Auto-created from ${count} estimate scope item${count===1?"":"s"}.`,schedule.order
          ));
      }
    }
    if(scheduleStatements.length)await d1.batch(scheduleStatements);
    const [updatedProject]=await db.select().from(projects).where(eq(projects.id,body.projectId)).limit(1);
    const updatedTasks=await db.select().from(tasks).where(eq(tasks.projectId,body.projectId)).orderBy(asc(tasks.plannedStart),asc(tasks.id));
    return Response.json({
      project:updatedProject,tasks:updatedTasks,imported:true,importType,itemCount:normalized.length,
      addedValue:importType==="Change Order"?replacementCost:0,message:importType==="Estimate"?"Estimate scope replaced and production plan updated":"Change order added to scope, schedule, and budget",
    });
  }catch(error){
    const message=error instanceof Error?error.message:"Unable to import estimate scope";
    if(message.toLowerCase().includes("unique")&&message.toLowerCase().includes("document"))return Response.json({error:"This document was already imported"},{status:409});
    return Response.json({error:message},{status:500});
  }
}
