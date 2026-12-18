import { and, desc, eq } from "drizzle-orm";
import { getD1, getDb } from "../../../db/index.ts";
import { documents, projectBilling } from "../../../db/schema.ts";
import { requireProjectAccess } from "../../../lib/server-auth.ts";

const ENTRY_TYPES=["Progress Billing","Change Order Billing","Payment Order","Billing"];
const BILLING_TYPES=new Set(["Billing","Progress Billing","Change Order Billing"]);
let tableReady:Promise<void>|null=null;

async function ensureTable(){
  if(tableReady)return tableReady;
  tableReady=(async()=>{const d1=await getD1();await d1.batch([
    d1.prepare(`CREATE TABLE IF NOT EXISTS project_billing (
      id TEXT PRIMARY KEY NOT NULL,
      project_id TEXT NOT NULL,
      entry_type TEXT NOT NULL DEFAULT 'Billing',
      reference TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL,
      billed_amount REAL NOT NULL DEFAULT 0,
      paid_amount REAL NOT NULL DEFAULT 0,
      issue_date TEXT NOT NULL,
      due_date TEXT NOT NULL DEFAULT '',
      paid_date TEXT NOT NULL DEFAULT '',
      document_id TEXT NOT NULL DEFAULT '',
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
    )`),
    d1.prepare("CREATE INDEX IF NOT EXISTS project_billing_project_idx ON project_billing (project_id, issue_date)"),
  ]);const columns=await d1.prepare("PRAGMA table_info(project_billing)").all();if(!(columns.results||[]).some(row=>String((row as Record<string,unknown>).name)==="due_date"))await d1.prepare("ALTER TABLE project_billing ADD COLUMN due_date TEXT NOT NULL DEFAULT ''").run();await d1.prepare(`CREATE TABLE IF NOT EXISTS ar_records (id TEXT PRIMARY KEY NOT NULL,source_key TEXT NOT NULL DEFAULT '',customer TEXT NOT NULL DEFAULT '',invoice_number TEXT NOT NULL DEFAULT '',project TEXT NOT NULL DEFAULT '',project_manager_id TEXT NOT NULL DEFAULT '',invoice_date TEXT NOT NULL DEFAULT '',due_date TEXT NOT NULL DEFAULT '',original_amount REAL NOT NULL DEFAULT 0,balance REAL NOT NULL DEFAULT 0,paid_amount REAL NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT '',aging_bucket TEXT NOT NULL DEFAULT '',data_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`).run();await d1.prepare("CREATE UNIQUE INDEX IF NOT EXISTS ar_records_source_idx ON ar_records(source_key)").run()})().catch(error=>{tableReady=null;throw error});
  return tableReady;
}

async function requireAccess(projectId:string){
  const access=await requireProjectAccess(projectId);
  if(access.error)return access;
  return {identity:access.identity,project:access.project};
}

function cleanBody(body:{entryType?:string;reference?:string;description?:string;billedAmount?:number;paidAmount?:number;issueDate?:string;dueDate?:string;paidDate?:string;documentId?:string}){
  const entryType=ENTRY_TYPES.includes(body.entryType||"")?body.entryType!:"Progress Billing",description=body.description?.trim().slice(0,240)||"",reference=body.reference?.trim().slice(0,80)||"";
  const billedAmount=Math.round(Math.abs(Number(body.billedAmount)||0)*100)/100,paidAmount=Math.round(Math.abs(Number(body.paidAmount)||0)*100)/100;
  const issueDate=/^\d{4}-\d{2}-\d{2}$/.test(body.issueDate||"")?body.issueDate!:new Date().toISOString().slice(0,10),defaultDue=new Date(`${issueDate}T12:00:00`);defaultDue.setDate(defaultDue.getDate()+30);const dueDate=/^\d{4}-\d{2}-\d{2}$/.test(body.dueDate||"")?body.dueDate!:defaultDue.toISOString().slice(0,10),paidDate=/^\d{4}-\d{2}-\d{2}$/.test(body.paidDate||"")?body.paidDate!:"";
  return {entryType,reference,description,billedAmount,paidAmount,issueDate,dueDate,paidDate,documentId:body.documentId?.trim()||""};
}

async function validate(body:ReturnType<typeof cleanBody>,projectId:string){
  if(!body.description)return "Enter a billing description";
  if(body.billedAmount<=0||body.billedAmount>10_000_000)return "Enter a billing or payment order amount up to $10,000,000";
  if(body.paidAmount>body.billedAmount)return "Paid amount cannot exceed the billed amount";
  if(body.documentId){const db=await getDb();const [document]=await db.select({id:documents.id}).from(documents).where(and(eq(documents.id,body.documentId),eq(documents.projectId,projectId))).limit(1);if(!document)return "Attached document was not found in this project"}
  return "";
}

const agingBucket=(dueDate:string)=>{const due=new Date(`${dueDate}T12:00:00`),days=Math.floor((Date.now()-due.getTime())/86400000);return days<=0?"Current":days<=30?"1–30 days":days<=60?"31–60 days":days<=90?"61–90 days":"90+ days"};
async function syncAr(entry:{id:string;entryType:string;reference:string;description:string;billedAmount:number;paidAmount:number;issueDate:string;dueDate:string},project:{id:string;name:string;jobNumber:string;projectManagers:string}){const d1=await getD1(),sourceKey=`project-billing:${entry.id}`,balance=Math.max(0,entry.billedAmount-entry.paidAmount);if(!BILLING_TYPES.has(entry.entryType)||balance<=0){await d1.prepare("DELETE FROM ar_records WHERE source_key=?").bind(sourceKey).run();return}let managerId="";try{managerId=(JSON.parse(project.projectManagers||"[]") as string[])[0]||""}catch{}const data={customer_name:project.name,document_no:entry.reference||entry.id.slice(0,8),invoice_date:entry.issueDate,due_date:entry.dueDate,days_aged:Math.max(0,Math.floor((Date.now()-new Date(`${entry.dueDate}T12:00:00`).getTime())/86400000)),total:balance,description:entry.description,billing_type:entry.entryType};await d1.prepare(`INSERT INTO ar_records (id,source_key,customer,invoice_number,project,project_manager_id,invoice_date,due_date,original_amount,balance,paid_amount,status,aging_bucket,data_json,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(source_key) DO UPDATE SET customer=excluded.customer,invoice_number=excluded.invoice_number,project=excluded.project,project_manager_id=excluded.project_manager_id,invoice_date=excluded.invoice_date,due_date=excluded.due_date,original_amount=excluded.original_amount,balance=excluded.balance,paid_amount=excluded.paid_amount,status=excluded.status,aging_bucket=excluded.aging_bucket,data_json=excluded.data_json,updated_at=CURRENT_TIMESTAMP`).bind(crypto.randomUUID(),sourceKey,project.name,entry.reference||entry.id.slice(0,8),project.name,managerId,entry.issueDate,entry.dueDate,entry.billedAmount,balance,entry.paidAmount,entry.paidAmount>0?"Partially paid":"Outstanding",agingBucket(entry.dueDate),JSON.stringify(data)).run()}

export async function GET(request:Request){
  try{await ensureTable();const projectId=new URL(request.url).searchParams.get("projectId")?.trim()||"";if(!projectId)return Response.json({error:"Project id is required"},{status:400});const access=await requireAccess(projectId);if(access.error)return access.error;const db=await getDb();const entries=await db.select().from(projectBilling).where(eq(projectBilling.projectId,projectId)).orderBy(desc(projectBilling.issueDate),desc(projectBilling.createdAt));return Response.json({entries})}catch(error){return Response.json({error:error instanceof Error?error.message:"Unable to load project billing"},{status:500})}
}

export async function POST(request:Request){
  try{await ensureTable();const requestBody=await request.json() as {projectId?:string;entryType?:string;reference?:string;description?:string;billedAmount?:number;paidAmount?:number;issueDate?:string;dueDate?:string;paidDate?:string;documentId?:string};const projectId=requestBody.projectId?.trim()||"";if(!projectId)return Response.json({error:"Project id is required"},{status:400});const access=await requireAccess(projectId);if(access.error)return access.error;const body=cleanBody(requestBody),error=await validate(body,projectId);if(error)return Response.json({error},{status:400});const db=await getDb();const [entry]=await db.insert(projectBilling).values({id:crypto.randomUUID(),projectId,...body,createdBy:access.identity!.email.toLowerCase()}).returning();await syncAr(entry,access.project!);return Response.json({entry},{status:201})}catch(error){return Response.json({error:error instanceof Error?error.message:"Unable to add billing entry"},{status:500})}
}

export async function PATCH(request:Request){
  try{await ensureTable();const requestBody=await request.json() as {id?:string;projectId?:string;entryType?:string;reference?:string;description?:string;billedAmount?:number;paidAmount?:number;issueDate?:string;dueDate?:string;paidDate?:string;documentId?:string};const projectId=requestBody.projectId?.trim()||"",id=requestBody.id?.trim()||"";if(!projectId||!id)return Response.json({error:"Billing and project ids are required"},{status:400});const access=await requireAccess(projectId);if(access.error)return access.error;const db=await getDb();const [existing]=await db.select().from(projectBilling).where(and(eq(projectBilling.id,id),eq(projectBilling.projectId,projectId))).limit(1);if(!existing)return Response.json({error:"Billing entry not found"},{status:404});const body=cleanBody(requestBody),error=await validate(body,projectId);if(error)return Response.json({error},{status:400});const [entry]=await db.update(projectBilling).set({...body,updatedAt:new Date().toISOString()}).where(eq(projectBilling.id,id)).returning();await syncAr(entry,access.project!);return Response.json({entry})}catch(error){return Response.json({error:error instanceof Error?error.message:"Unable to update billing entry"},{status:500})}
}

export async function DELETE(request:Request){
  try{await ensureTable();const body=await request.json() as {id?:string;projectId?:string};const projectId=body.projectId?.trim()||"",id=body.id?.trim()||"";if(!projectId||!id)return Response.json({error:"Billing and project ids are required"},{status:400});const access=await requireAccess(projectId);if(access.error)return access.error;const db=await getDb();const [existing]=await db.select().from(projectBilling).where(and(eq(projectBilling.id,id),eq(projectBilling.projectId,projectId))).limit(1);if(!existing)return Response.json({error:"Billing entry not found"},{status:404});await db.delete(projectBilling).where(eq(projectBilling.id,id));const d1=await getD1();await d1.prepare("DELETE FROM ar_records WHERE source_key=?").bind(`project-billing:${id}`).run();return Response.json({deleted:id})}catch(error){return Response.json({error:error instanceof Error?error.message:"Unable to delete billing entry"},{status:500})}
}
