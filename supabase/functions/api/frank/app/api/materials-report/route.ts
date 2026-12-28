import { eq } from "drizzle-orm";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getDb } from "../../../db/index.ts";
import { tasks } from "../../../db/schema.ts";
import { buildMaterialTakeoff, materialQuantityLabel } from "../../../lib/materials.ts";
import { drawRhinoReportLogo, embedRhinoReportLogo } from "../../../lib/pdf-brand.ts";
import { projectManagerNames } from "../../../lib/project-managers.ts";
import { requireProjectAccess } from "../../../lib/server-auth.ts";
import { superintendentName } from "../../../lib/superintendents.ts";

const ORANGE=rgb(246/255,139/255,51/255),CHARCOAL=rgb(61/255,61/255,63/255),MUTED=rgb(.46,.46,.48),LINE=rgb(.9,.89,.88),WHITE=rgb(1,1,1);
const safe=(value:unknown,max=80)=>String(value??"").replace(/[^\x20-\x7E]/g," ").replace(/\s+/g," ").trim().slice(0,max);

export async function GET(request:Request){
  try{
    const projectId=new URL(request.url).searchParams.get("projectId")?.trim()||"";if(!projectId)return Response.json({error:"Project id is required"},{status:400});
    const access=await requireProjectAccess(projectId);if(access.error)return access.error;const project=access.project;
    const db=await getDb();
    const projectTasks=await db.select().from(tasks).where(eq(tasks.projectId,projectId)),materials=buildMaterialTakeoff(projectTasks),trades=new Set(materials.map(item=>item.trade)).size;
    const pdf=await PDFDocument.create();pdf.setTitle(`${safe(project.name)} Materials List`);pdf.setAuthor("Rhino Project Management (RPM)");const regular=await pdf.embedFont(StandardFonts.Helvetica),bold=await pdf.embedFont(StandardFonts.HelveticaBold),logo=await embedRhinoReportLogo(pdf),generated=new Date().toLocaleString("en-US",{dateStyle:"medium",timeStyle:"short",timeZone:"America/Los_Angeles"}),perPage=16,projectDetails=`${safe(project.address,38)} | Project Manager: ${safe(projectManagerNames(project.projectManagers),28)} | Superintendent: ${safe(superintendentName(project.superintendentId),24)}`;
    for(let offset=0;offset<Math.max(1,materials.length);offset+=perPage){
      const page=pdf.addPage([792,612]);page.drawRectangle({x:0,y:540,width:792,height:72,color:CHARCOAL});page.drawRectangle({x:0,y:540,width:9,height:72,color:ORANGE});page.drawText("RHINO PROJECT MANAGEMENT (RPM)",{x:28,y:588,size:8,font:bold,color:ORANGE});page.drawText(`${safe(project.name,52)} - MAJOR MATERIALS LIST`,{x:28,y:564,size:17,font:bold,color:WHITE});page.drawText(projectDetails,{x:28,y:548,size:7,font:regular,color:rgb(.82,.82,.82)});page.drawText(`Generated ${generated} PT`,{x:585,y:548,size:6.5,font:regular,color:rgb(.75,.75,.75)});drawRhinoReportLogo(page,logo);
      if(offset===0){const cards=[["MATERIAL LINES",String(materials.length)],["TRADES",String(trades)],["WASTE FACTOR","10%"],["EXCLUDED","Detach / reset"]];cards.forEach((card,index)=>{const x=28+index*184;page.drawRectangle({x,y:492,width:171,height:36,color:rgb(.975,.97,.96),borderColor:LINE,borderWidth:.6});page.drawText(card[0],{x:x+9,y:514,size:6,font:bold,color:MUTED});page.drawText(card[1],{x:x+9,y:500,size:12,font:bold,color:index===3?ORANGE:CHARCOAL})})}
      const tableTop=offset===0?466:515,headers=["TRADE","MATERIAL","ESTIMATE","WITH WASTE","BUY","CALCULATION"],widths=[82,190,76,82,135,171];let headerX=28;page.drawRectangle({x:28,y:tableTop-4,width:736,height:25,color:rgb(.95,.945,.935)});headers.forEach((header,index)=>{page.drawText(header,{x:headerX+5,y:tableTop+5,size:6,font:bold,color:MUTED});headerX+=widths[index]});
      materials.slice(offset,offset+perPage).forEach((item,index)=>{const y=tableTop-31-index*27,values=[item.trade,item.material,materialQuantityLabel(item.estimateQuantity,item.estimateUnit),materialQuantityLabel(item.adjustedQuantity,item.adjustedUnit),materialQuantityLabel(item.purchaseQuantity,item.purchaseUnit),item.assumption];let x=28;page.drawLine({start:{x:28,y:y-7},end:{x:764,y:y-7},thickness:.5,color:LINE});values.forEach((value,column)=>{page.drawText(safe(value,column===1?34:column===5?31:23),{x:x+5,y,size:column===4?7.5:7,font:column===1||column===4?bold:regular,color:CHARCOAL});x+=widths[column]})});
      page.drawText("Rhino Restores | Replacement purchasing scope only | Detach/reset, removal-only work, labor, and minor consumables excluded",{x:28,y:18,size:6.5,font:regular,color:MUTED});page.drawText(`Page ${pdf.getPageCount()}`,{x:720,y:18,size:6.5,font:regular,color:MUTED});
    }
    const bytes=await pdf.save(),fileName=`${safe(project.name,60).toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"project"}-materials-list.pdf`;return new Response(bytes,{headers:{"content-type":"application/pdf","content-disposition":`attachment; filename="${fileName}"`,"cache-control":"private, no-store"}});
  }catch(error){return Response.json({error:error instanceof Error?error.message:"Unable to generate materials PDF"},{status:500})}
}
