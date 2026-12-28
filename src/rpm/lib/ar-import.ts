import * as XLSX from "xlsx";

export type ArColumn={key:string;label:string;type:"text"|"number"|"date"};
export type ArImportRow={sourceKey:string;customer:string;invoiceNumber:string;project:string;projectManagerId:string;invoiceDate:string;dueDate:string;originalAmount:number;balance:number;paidAmount:number;status:string;agingBucket:string;data:Record<string,string|number>};

const clean=(value:unknown)=>String(value??"").trim();
const keyFor=(label:string,index:number)=>{const key=label.toLowerCase().replace(/[^a-z0-9]+/g,"_").replace(/^_|_$/g,"");return key||`column_${index+1}`};
const numberValue=(value:unknown)=>{if(typeof value==="number")return Number.isFinite(value)?value:0;const text=clean(value);const negative=/^\(.*\)$/.test(text);const parsed=Number(text.replace(/[,$%() ]/g,""));return Number.isFinite(parsed)?(negative?-parsed:parsed):0};
const isoDate=(value:unknown)=>{if(value instanceof Date&&!Number.isNaN(value.getTime()))return value.toISOString().slice(0,10);if(typeof value==="number"){const parsed=XLSX.SSF.parse_date_code(value);if(parsed)return `${parsed.y}-${String(parsed.m).padStart(2,"0")}-${String(parsed.d).padStart(2,"0")}`}const text=clean(value);if(!text)return "";const date=new Date(text);return Number.isNaN(date.getTime())?text:date.toISOString().slice(0,10)};
const findColumn=(columns:ArColumn[],patterns:RegExp[])=>columns.find(column=>patterns.some(pattern=>pattern.test(column.label.toLowerCase())))?.key||"";
const ageBucket=(dueDate:string)=>{if(!dueDate)return "Unscheduled";const due=new Date(`${dueDate.slice(0,10)}T12:00:00`);if(Number.isNaN(due.getTime()))return "Unscheduled";const days=Math.floor((Date.now()-due.getTime())/86400000);return days<=0?"Current":days<=30?"1–30 days":days<=60?"31–60 days":days<=90?"61–90 days":"90+ days"};
const bucketFromDays=(value:unknown,dueDate:string)=>{const days=numberValue(value);if(clean(value)&&Number.isFinite(days))return days<=0?"Current":days<=30?"1–30 days":days<=60?"31–60 days":days<=90?"61–90 days":"90+ days";return ageBucket(dueDate)};
const managerId=(value:unknown)=>{const name=clean(value).toLowerCase();if(name.includes("freddie"))return "freddie-solari";if(name.includes("david"))return "david-mensonides";if(name.includes("jacob")||name.includes("jake"))return "jacob-seabridge";if(name.includes("alice"))return "alice-deberry";if(name.includes("tina"))return "tina-jones";return ""};

export function normalizeArData(data:Record<string,unknown>,columns:ArColumn[],fallbackKey=""):ArImportRow{
  const customerKey=findColumn(columns,[/^customer name$/,/customer.*name/,/^name$/,/client.*name/,/insured.*name/,/client/,/insured/]);
  const invoiceKey=findColumn(columns,[/^document\s*(?:number|no\.?|#)$/,/document.*(?:number|no\.?|#)/,/purchase order/,/^po\s*(?:number|no\.?|#)?$/,/^p\.o\./,/invoice.*(?:number|no\.?|#)/,/^invoice$/,/inv\.?\s*#/]);
  const projectKey=findColumn(columns,[/project/,/job.*(?:number|no\.?|#)/,/job name/]);
  const managerKey=findColumn(columns,[/project manager/,/^pm$/,/\bmanager\b/]);
  const invoiceDateKey=findColumn(columns,[/invoice date/,/billing date/,/date billed/,/^date$/]);
  const dueDateKey=findColumn(columns,[/due date/,/date due/]);
  const originalKey=findColumn(columns,[/original.*amount/,/invoice.*amount/,/total billed/,/^amount$/]);
  const balanceKey=findColumn(columns,[/^total$/,/amount owed/,/document amount/,/balance/,/outstanding/,/open amount/,/amount due/,/remaining/,/^amount$/]);
  const paidKey=findColumn(columns,[/paid amount/,/amount paid/,/payments? received/,/^paid$/]);
  const statusKey=findColumn(columns,[/^status$/,/payment status/]);
  const agingKey=findColumn(columns,[/days aged/,/aging bucket/,/age bucket/,/^aging$/,/days outstanding/]);
  const typed:Record<string,string|number>={};for(const column of columns){const value=data[column.key];typed[column.key]=column.type==="number"?numberValue(value):column.type==="date"?isoDate(value):clean(value)}
  const invoiceNumber=clean(typed[invoiceKey]),customer=clean(typed[customerKey]),project=clean(typed[projectKey]),invoiceDate=isoDate(typed[invoiceDateKey]),dueDate=isoDate(typed[dueDateKey]);
  const originalAmount=numberValue(typed[originalKey]),balance=balanceKey?numberValue(typed[balanceKey]):Math.max(0,originalAmount-numberValue(typed[paidKey])),paidAmount=paidKey?numberValue(typed[paidKey]):Math.max(0,originalAmount-balance);
  const sourceBase=[invoiceNumber,project,customer,invoiceDate].filter(Boolean).join("|").toLowerCase().replace(/[^a-z0-9|]+/g,"-");
  return {sourceKey:sourceBase||fallbackKey||crypto.randomUUID(),customer,invoiceNumber,project,projectManagerId:managerId(typed[managerKey]),invoiceDate,dueDate,originalAmount,balance,paidAmount,status:clean(typed[statusKey])||(balance<=0?"Paid":"Outstanding"),agingBucket:agingKey?bucketFromDays(typed[agingKey],dueDate):ageBucket(dueDate),data:typed};
}

export function parseArWorkbook(buffer:ArrayBuffer){
  const workbook=XLSX.read(buffer,{type:"array",cellDates:true});let best:{name:string;rows:unknown[][];headerIndex:number;score:number}|null=null;
  for(const name of workbook.SheetNames){const rows=XLSX.utils.sheet_to_json<unknown[]>(workbook.Sheets[name],{header:1,defval:"",raw:true});for(let index=0;index<Math.min(20,rows.length);index++){const labels=rows[index].map(clean),filled=labels.filter(Boolean).length,keywords=labels.filter(label=>/(invoice|customer|client|balance|amount|due|aging|project|job|paid)/i.test(label)).length,score=filled+keywords*4;if(filled>=2&&(!best||score>best.score))best={name,rows,headerIndex:index,score}}}
  if(!best)throw new Error("No AR table headers were found in this workbook.");
  const labels=best.rows[best.headerIndex].map(clean),seen=new Map<string,number>();const columns:ArColumn[]=labels.map((label,index)=>{let key=keyFor(label,index);const count=seen.get(key)||0;seen.set(key,count+1);if(count)key=`${key}_${count+1}`;const lower=label.toLowerCase(),type:ArColumn["type"]=/date|due/.test(lower)?"date":/amount|balance|total|paid|revenue|invoice value|days|age/.test(lower)?"number":"text";return {key,label:label||`Column ${index+1}`,type}}).filter((_,index)=>labels[index]);
  const keptIndexes=labels.map((label,index)=>label?index:-1).filter(index=>index>=0),customerKey=findColumn(columns,[/^customer name$/,/customer.*name/,/^name$/,/client.*name/,/insured.*name/,/client/,/insured/]),documentKey=findColumn(columns,[/^document\s*(?:number|no\.?|#)$/,/document.*(?:number|no\.?|#)/,/purchase order/,/^po\s*(?:number|no\.?|#)?$/,/invoice.*(?:number|no\.?|#)/,/^invoice$/]);const rows:ArImportRow[]=[],sourceCounts=new Map<string,number>();let currentCustomer="";
  for(let rowIndex=best.headerIndex+1;rowIndex<best.rows.length;rowIndex++){const row=best.rows[rowIndex];if(!keptIndexes.some(index=>clean(row[index])))continue;const data:Record<string,unknown>={};columns.forEach((column,columnIndex)=>{data[column.key]=row[keptIndexes[columnIndex]]});const statedCustomer=clean(data[customerKey]);if(statedCustomer&&!/^(?:grand\s+)?totals?$/i.test(statedCustomer))currentCustomer=statedCustomer;if(customerKey&&!statedCustomer&&currentCustomer)data[customerKey]=currentCustomer;const documentNumber=clean(data[documentKey]),rowText=Object.values(data).map(clean).join(" ");if(!documentNumber||/^(?:grand\s+)?total/i.test(documentNumber)||/grand\s+total/i.test(rowText))continue;const normalized=normalizeArData(data,columns,`${best.name}-${rowIndex+1}`),identity=`${normalized.customer} ${normalized.invoiceNumber} ${normalized.project}`.trim();if(!identity)continue;const duplicate=sourceCounts.get(normalized.sourceKey)||0;sourceCounts.set(normalized.sourceKey,duplicate+1);if(duplicate)normalized.sourceKey=`${normalized.sourceKey}|${duplicate+1}`;rows.push(normalized)}
  if(!rows.length)throw new Error("The workbook has headers, but no AR records were found beneath them.");return {sheetName:best.name,columns,rows};
}
