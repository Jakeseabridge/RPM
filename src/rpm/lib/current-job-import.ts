import * as XLSX from "xlsx";

export type ImportedCurrentJob={projectManagers:string[];superintendentId:string;clientName:string;valuation:number;progress:number;jobUpdate:string;lod:string;supplementNeeded:string;changeOrder:string;paymentType:string;location:string;priority:string;sourceKey:string};

const clean=(value:unknown)=>String(value??"").trim();
const sourceKey=(value:string)=>value.toLowerCase().replace(/&/g,"and").replace(/[^a-z0-9]+/g,"").replace(/^the/,"");
const matchKey=(value:string)=>{const key=sourceKey(value).replace("kennddy","kennedy").replace("frietas","freitas");return ({kennedy1:"kennedy",firstunitarianchurch:"church",zavalajr:"zavala"} as Record<string,string>)[key]||key};
const numberValue=(value:unknown)=>{if(typeof value==="number")return value;return Number(clean(value).replace(/[$,% ,]/g,""))||0};
const progressValue=(value:unknown)=>{if(typeof value==="number")return Math.max(0,Math.min(1,value));const text=clean(value);const parsed=numberValue(value);return Math.max(0,Math.min(1,text.includes("%")?parsed/100:parsed>1?parsed/100:parsed))};
const managerIds=(value:unknown)=>{const names=clean(value).toLowerCase(),ids:string[]=[];if(/\bfreddie\b/.test(names))ids.push("freddie-solari");if(/\bdavid\b/.test(names))ids.push("david-mensonides");if(/\b(?:jake|jacob)\b/.test(names))ids.push("jacob-seabridge");if(/\balice\b/.test(names))ids.push("alice-deberry");if(/\btina\b/.test(names))ids.push("tina-jones");return [...new Set(ids)]};
const superintendentId=(value:unknown)=>{const name=clean(value).toLowerCase();return name.startsWith("sergio")?"sergio-olivas":name.startsWith("edgar")?"edgar-vasquez":name.startsWith("jose")?"jose-castro":name.startsWith("joe")?"joe-aguilera":""};

export function parseCurrentJobsWorkbook(buffer:ArrayBuffer):ImportedCurrentJob[]{
  const workbook=XLSX.read(buffer,{type:"array",cellDates:true}),sheetRows=workbook.SheetNames.map(name=>({name,rows:XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[name],{header:1,defval:"",raw:true})}));
  const managerSheet=sheetRows.find(sheet=>sheet.rows.some(row=>clean(row[0]).toLowerCase().includes("project manager")))||sheetRows[0],superintendentSheet=sheetRows.find(sheet=>sheet!==managerSheet&&sheet.rows.some(row=>clean(row[0]).toLowerCase().includes("supe")));
  const jobs:ImportedCurrentJob[]=[];
  for(const row of managerSheet?.rows.slice(1)||[]){const clientName=clean(row[2]);if(!clientName||clientName.toUpperCase()==="TOTAL")continue;jobs.push({projectManagers:managerIds(row[0]),superintendentId:superintendentId(row[1]),clientName,valuation:numberValue(row[3]),progress:progressValue(row[5]),jobUpdate:clean(row[6]),lod:clean(row[7]),supplementNeeded:clean(row[8]),changeOrder:clean(row[9]),paymentType:clean(row[10]),location:"",priority:"",sourceKey:sourceKey(clientName)})}
  for(const row of superintendentSheet?.rows.slice(1)||[]){const clientName=clean(row[1]);if(!clientName)continue;const key=matchKey(clientName);let job=jobs.find(item=>matchKey(item.clientName)===key);if(!job){job={projectManagers:[],superintendentId:"",clientName,valuation:0,progress:0,jobUpdate:"",lod:"",supplementNeeded:"",changeOrder:"",paymentType:"",location:"",priority:"",sourceKey:sourceKey(clientName)};jobs.push(job)}job.superintendentId=superintendentId(row[0])||job.superintendentId;if(!job.valuation)job.valuation=numberValue(row[2]);job.location=clean(row[3])||job.location;job.priority=clean(row[4])||job.priority;const note=clean(row[5]);if(note&&!job.jobUpdate)job.jobUpdate=note;else if(note&&!job.jobUpdate.toLowerCase().includes(note.toLowerCase()))job.jobUpdate=`${job.jobUpdate} | ${note}`}
  return jobs.map(job=>({...job,projectManagers:[...new Set(job.projectManagers)],sourceKey:sourceKey(job.clientName)})).sort((a,b)=>a.clientName.localeCompare(b.clientName));
}
