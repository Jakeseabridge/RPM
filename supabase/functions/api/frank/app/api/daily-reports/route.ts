import { getD1, getR2 } from "../../../db/index.ts";
import { requireProjectAccess } from "../../../lib/server-auth.ts";

const MAX_PHOTOS = 20;
const MAX_PHOTO_SIZE = 50 * 1024 * 1024;
let reportsReady: Promise<void> | null = null;

type DailyReportRow = {
  id:string; projectId:string; reportDate:string; weather:string; temperature:string; crewCount:number;
  workPerformed:string; deliveries:string; issues:string; safetyClear:number; submittedBy:string; submittedAt:string;
};
type DailyReportPhotoRow = {
  id:string; reportId:string; projectId:string; fileName:string; contentType:string; size:number; uploadedAt:string;
};

async function ensureReportsTables(){
  if(reportsReady)return reportsReady;
  reportsReady=(async()=>{
    const d1=await getD1();
    await d1.batch([
      d1.prepare(`CREATE TABLE IF NOT EXISTS daily_reports (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL,
        report_date TEXT NOT NULL,
        weather TEXT NOT NULL,
        temperature TEXT NOT NULL DEFAULT '',
        crew_count INTEGER NOT NULL DEFAULT 0,
        work_performed TEXT NOT NULL DEFAULT '',
        deliveries TEXT NOT NULL DEFAULT '',
        issues TEXT NOT NULL DEFAULT '',
        safety_clear INTEGER NOT NULL DEFAULT 1,
        submitted_by TEXT NOT NULL,
        submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`),
      d1.prepare("CREATE INDEX IF NOT EXISTS daily_reports_project_idx ON daily_reports (project_id, report_date)"),
      d1.prepare(`CREATE TABLE IF NOT EXISTS daily_report_photos (
        id TEXT PRIMARY KEY NOT NULL,
        report_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        file_name TEXT NOT NULL,
        storage_key TEXT NOT NULL,
        content_type TEXT NOT NULL DEFAULT 'image/jpeg',
        size INTEGER NOT NULL DEFAULT 0,
        uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (report_id) REFERENCES daily_reports(id) ON DELETE CASCADE,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`),
      d1.prepare("CREATE INDEX IF NOT EXISTS daily_report_photos_report_idx ON daily_report_photos (report_id)"),
      d1.prepare("CREATE INDEX IF NOT EXISTS daily_report_photos_project_idx ON daily_report_photos (project_id)"),
    ]);
  })().catch(error=>{reportsReady=null;throw error});
  return reportsReady;
}

function safeFileName(value:string){
  return value.replace(/[\r\n"]/g,"").replace(/[^a-zA-Z0-9._() -]/g,"_").slice(0,180)||"site-photo.jpg";
}

function photoContentType(file:File,fileName:string){
  if(file.type.startsWith("image/")&&file.type!=="image/svg+xml")return file.type;
  const extension=fileName.toLowerCase().split(".").pop();
  return ({jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",gif:"image/gif",webp:"image/webp",heic:"image/heic",heif:"image/heif"} as Record<string,string>)[extension??""]??"";
}

export async function GET(request:Request){
  try{
    await ensureReportsTables();
    const d1=await getD1();
    const url=new URL(request.url);
    const photoId=url.searchParams.get("photoId");
    if(photoId){
      const result=await d1.prepare(`SELECT project_id AS projectId, file_name AS fileName, storage_key AS storageKey, content_type AS contentType, size
        FROM daily_report_photos WHERE id = ?`).bind(photoId).first<{projectId:string;fileName:string;storageKey:string;contentType:string;size:number}>();
      if(!result)return Response.json({error:"Photo not found"},{status:404});
      const access=await requireProjectAccess(result.projectId);if(access.error)return access.error;
      const bucket=await getR2();
      const object=await bucket.get(result.storageKey);
      if(!object)return Response.json({error:"Stored photo not found"},{status:404});
      return new Response(object.body,{headers:{
        "content-type":result.contentType,
        "content-length":String(result.size),
        "content-disposition":`inline; filename="${safeFileName(result.fileName)}"`,
        "cache-control":"private, no-store",
        "x-content-type-options":"nosniff",
      }});
    }
    const projectId=url.searchParams.get("projectId");
    if(!projectId)return Response.json({error:"Project id is required"},{status:400});
    const access=await requireProjectAccess(projectId);if(access.error)return access.error;
    const reportResult=await d1.prepare(`SELECT id, project_id AS projectId, report_date AS reportDate, weather, temperature,
      crew_count AS crewCount, work_performed AS workPerformed, deliveries, issues, safety_clear AS safetyClear,
      submitted_by AS submittedBy, submitted_at AS submittedAt
      FROM daily_reports WHERE project_id = ? ORDER BY report_date DESC, submitted_at DESC`).bind(projectId).all();
    const photoResult=await d1.prepare(`SELECT id, report_id AS reportId, project_id AS projectId, file_name AS fileName,
      content_type AS contentType, size, uploaded_at AS uploadedAt
      FROM daily_report_photos WHERE project_id = ? ORDER BY uploaded_at ASC`).bind(projectId).all();
    const photos=(photoResult.results??[]) as unknown as DailyReportPhotoRow[];
    const reports=((reportResult.results??[]) as unknown as DailyReportRow[]).map(report=>({
      ...report,
      safetyClear:Boolean(report.safetyClear),
      photos:photos.filter(photo=>photo.reportId===report.id),
    }));
    return Response.json({reports});
  }catch(error){
    return Response.json({error:error instanceof Error?error.message:"Unable to load daily reports"},{status:500});
  }
}

export async function POST(request:Request){
  try{
    await ensureReportsTables();
    const d1=await getD1();
    const contentType=request.headers.get("content-type")??"";
    if(contentType.includes("application/json")){
      const body=await request.json() as {
        projectId?:string; reportDate?:string; weather?:string; temperature?:string; crewCount?:number;
        workPerformed?:string; deliveries?:string; issues?:string; safetyClear?:boolean;
      };
      if(!body.projectId)return Response.json({error:"Choose a project for this report"},{status:400});
      if(!body.reportDate)return Response.json({error:"Report date is required"},{status:400});
      const access=await requireProjectAccess(body.projectId);if(access.error)return access.error;
      const id=crypto.randomUUID();
      await d1.prepare(`INSERT INTO daily_reports
        (id, project_id, report_date, weather, temperature, crew_count, work_performed, deliveries, issues, safety_clear, submitted_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
          id,body.projectId,body.reportDate,body.weather?.trim()||"Not recorded",body.temperature?.trim()||"",
          Math.max(0,Math.round(Number(body.crewCount)||0)),body.workPerformed?.trim()||"",body.deliveries?.trim()||"",
          body.issues?.trim()||"",body.safetyClear===false?0:1,access.email
        ).run();
      const report=await d1.prepare(`SELECT id, project_id AS projectId, report_date AS reportDate, weather, temperature,
        crew_count AS crewCount, work_performed AS workPerformed, deliveries, issues, safety_clear AS safetyClear,
        submitted_by AS submittedBy, submitted_at AS submittedAt FROM daily_reports WHERE id = ?`).bind(id).first<DailyReportRow>();
      return Response.json({report:{...report,safetyClear:Boolean(report?.safetyClear),photos:[]}},{status:201});
    }

    const formData=await request.formData();
    const reportId=String(formData.get("reportId")??"").trim();
    const file=formData.get("photo");
    if(!reportId)return Response.json({error:"Daily report id is required"},{status:400});
    if(!(file instanceof File)||!file.size)return Response.json({error:"Choose a photo to upload"},{status:400});
    if(file.size>MAX_PHOTO_SIZE)return Response.json({error:"Photos must be 50 MB or smaller"},{status:400});
    const report=await d1.prepare("SELECT project_id AS projectId FROM daily_reports WHERE id = ?").bind(reportId).first<{projectId:string}>();
    if(!report)return Response.json({error:"Daily report not found"},{status:404});
    const access=await requireProjectAccess(report.projectId);if(access.error)return access.error;
    const current=await d1.prepare("SELECT COUNT(*) AS count FROM daily_report_photos WHERE report_id = ?").bind(reportId).first<{count:number}>();
    if((current?.count??0)>=MAX_PHOTOS)return Response.json({error:"A daily report can contain up to 20 photos"},{status:400});
    const cleanName=safeFileName(file.name);
    const storedContentType=photoContentType(file,cleanName);
    if(!storedContentType)return Response.json({error:"Daily report attachments must be photos"},{status:400});
    const id=crypto.randomUUID();
    const storageKey=`projects/${report.projectId}/daily-reports/${reportId}/${id}/${cleanName}`;
    const bucket=await getR2();
    await bucket.put(storageKey,file.stream(),{
      httpMetadata:{contentType:storedContentType},
      customMetadata:{projectId:report.projectId,reportId,uploadedBy:access.email},
    });
    try{
      await d1.prepare(`INSERT INTO daily_report_photos
        (id, report_id, project_id, file_name, storage_key, content_type, size)
        VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(id,reportId,report.projectId,cleanName,storageKey,storedContentType,file.size).run();
    }catch(error){
      await bucket.delete(storageKey);
      throw error;
    }
    const photo:DailyReportPhotoRow={id,reportId,projectId:report.projectId,fileName:cleanName,contentType:storedContentType,size:file.size,uploadedAt:new Date().toISOString()};
    return Response.json({photo},{status:201});
  }catch(error){
    return Response.json({error:error instanceof Error?error.message:"Unable to save daily report"},{status:500});
  }
}
