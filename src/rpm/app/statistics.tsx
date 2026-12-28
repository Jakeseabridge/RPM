"use client";

import { useEffect, useState } from "react";
import { projectManagerNames } from "../lib/project-managers";
import { SUPERINTENDENTS, superintendentName } from "../lib/superintendents";

type Project = {
  id:string;name:string;address:string;lossType:string;status:string;replacementCost:number;
  actualCashValue:number;superintendentId:string;projectManagers:string;targetStart:string;importedAt:string;
};
type Task = {
  id:string;projectId:string;sourceType?:string;trade:string;budget:number;depreciation?:number;
  status:string;priority:string;assignedTo:string;plannedStart:string;plannedFinish:string;
};
type ProjectDocument = { id:string;projectId:string;category:string;size:number;uploadedAt:string };
type DailyReport = { id:string;projectId:string;reportDate:string;crewCount:number;issues:string;safetyClear:number;weather:string;submittedAt:string };
type Milestone = { id:string;projectId:string;targetDate:string;status:string;trade:string };
type ScopeImport = { id:string;projectId:string;importType:string;replacementCost:number;actualCashValue:number;itemCount:number;importedAt:string };
type ProjectCost = { id:string;projectId:string;costType:"Material"|"Subcontractor Bid"|"Credit";trade:string;vendor:string;description:string;amount:number;costDate:string;status:string;createdAt:string };
type StatisticsData = {
  profile:{displayName:string;role:string}|null;projects:Project[];tasks:Task[];
  documents:ProjectDocument[];reports:DailyReport[];milestones:Milestone[];imports:ScopeImport[];costs:ProjectCost[];
};
type Metric = { id:string;label:string;value:string;numeric:number;detail:string;category:string };
type ChartPoint = { label:string;value:number;formatted:string };
type ChartType = "bar"|"donut"|"line"|"table";

const EMPTY_DATA:StatisticsData={profile:null,projects:[],tasks:[],documents:[],reports:[],milestones:[],imports:[],costs:[]};
const TEMPLATES:Record<string,string[]> = {
  executive:["total-job-value","production-budget","recorded-costs","remaining-production-budget","cost-utilization","project-count","active-projects","task-completion","field-reports"],
  financial:["total-job-value","base-estimate-value","change-order-value","production-budget","recorded-costs","material-costs","subcontractor-costs","credits-applied","remaining-production-budget","cost-utilization","projected-gross-spread","over-budget-projects","retained-value","actual-cash-value","depreciation","average-job-value"],
  production:["scope-value","scope-items","completed-tasks","task-completion","open-tasks","overdue-tasks","high-priority","assigned-tasks","active-trades","average-duration"],
  field:["field-reports","report-coverage","crew-days","average-crew","issue-reports","safety-flags","milestones","completed-milestones","overdue-milestones","projects-without-reports"],
};

function money(value:number){return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(value||0)}
function compactNumber(value:number){return new Intl.NumberFormat("en-US",{notation:"compact",maximumFractionDigits:1}).format(value||0)}
function wholeNumber(value:number){return new Intl.NumberFormat("en-US",{maximumFractionDigits:0}).format(value||0)}
function percent(value:number){return `${Math.max(0,value||0).toFixed(1)}%`}
function storageSize(value:number){if(value<1024)return `${value} B`;if(value<1024*1024)return `${(value/1024).toFixed(1)} KB`;if(value<1024*1024*1024)return `${(value/1024/1024).toFixed(1)} MB`;return `${(value/1024/1024/1024).toFixed(2)} GB`}

function StatisticsChart({points,type}:{points:ChartPoint[];type:ChartType}){
  const shown=points.filter(point=>Number.isFinite(point.value)).slice(0,12);
  if(!shown.length)return <div className="statistics-chart-empty"><span>◫</span><strong>No chart data for these filters</strong><p>Choose a different dataset or expand the project filters.</p></div>;
  if(type==="table")return <div className="statistics-chart-table"><div><strong>GROUP</strong><strong>VALUE</strong></div>{shown.map(point=><div key={point.label}><span>{point.label}</span><strong>{point.formatted}</strong></div>)}</div>;
  const max=Math.max(1,...shown.map(point=>Math.max(0,point.value)));
  if(type==="line"){
    const width=760,height=265,padX=44,padY=34;
    const coordinates=shown.map((point,index)=>({
      x:shown.length===1?width/2:padX+index*(width-padX*2)/(shown.length-1),
      y:height-padY-(Math.max(0,point.value)/max)*(height-padY*2),
      point,
    }));
    return <div className="statistics-line-chart"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Line chart"><line x1={padX} y1={height-padY} x2={width-padX} y2={height-padY} className="chart-axis"/><line x1={padX} y1={padY} x2={padX} y2={height-padY} className="chart-axis"/><polyline points={coordinates.map(point=>`${point.x},${point.y}`).join(" ")} className="chart-line"/>{coordinates.map(point=><g key={point.point.label}><circle cx={point.x} cy={point.y} r="5" className="chart-dot"/><text x={point.x} y={point.y-12} textAnchor="middle" className="chart-value">{point.point.formatted}</text></g>)}</svg><div className="line-labels">{shown.map(point=><span key={point.label}>{point.label}</span>)}</div></div>;
  }
  if(type==="donut"){
    const total=shown.reduce((sum,point)=>sum+Math.max(0,point.value),0)||1;
    const colors=["#f68b33","#3d3d3f","#397557","#517baa","#9d639e","#c78c3d","#77777b","#c75040","#6f9d91","#a8a15a","#6f718e","#b77962"];
    const stops=shown.map((point,index)=>{const start=shown.slice(0,index).reduce((sum,item)=>sum+Math.max(0,item.value),0)/total*100;const end=start+Math.max(0,point.value)/total*100;return `${colors[index%colors.length]} ${start}% ${end}%`}).join(",");
    return <div className="statistics-donut"><div className="donut-graphic" style={{background:`conic-gradient(${stops})`}}><div><small>TOTAL</small><strong>{compactNumber(shown.reduce((sum,point)=>sum+point.value,0))}</strong></div></div><div className="donut-legend">{shown.map((point,index)=><div key={point.label}><i style={{background:colors[index%colors.length]}}/><span>{point.label}</span><strong>{((point.value/total)*100).toFixed(1)}%</strong><small>{point.formatted}</small></div>)}</div></div>;
  }
  return <div className="statistics-bars">{shown.map((point,index)=><div className="statistics-bar-row" key={point.label}><span>{point.label}</span><div><i style={{width:`${Math.max(1,Math.max(0,point.value)/max*100)}%`}} className={index===0?"leader":""}/></div><strong>{point.formatted}</strong></div>)}</div>;
}

export default function Statistics({flash}:{flash:(message:string)=>void}){
  const [data,setData]=useState<StatisticsData>(EMPTY_DATA);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState("");
  const [projectFilter,setProjectFilter]=useState("all");
  const [statusFilter,setStatusFilter]=useState("all");
  const [superintendentFilter,setSuperintendentFilter]=useState("all");
  const [dateFrom,setDateFrom]=useState("");
  const [dateTo,setDateTo]=useState("");
  const [template,setTemplate]=useState("executive");
  const [selectedMetrics,setSelectedMetrics]=useState<string[]>(TEMPLATES.executive);
  const [chartDatasetId,setChartDatasetId]=useState("value-project");
  const [chartType,setChartType]=useState<ChartType>("bar");
  const [reportTitle,setReportTitle]=useState("RPM construction performance report");
  const [running,setRunning]=useState(false);

  useEffect(()=>{
    let active=true;
    fetch("/api/statistics")
      .then(async response=>{const body=await response.json();if(!response.ok)throw new Error(body.error||"Unable to load statistics");return body})
      .then(body=>{if(active)setData({profile:body.profile||null,projects:body.projects||[],tasks:body.tasks||[],documents:body.documents||[],reports:body.reports||[],milestones:body.milestones||[],imports:body.imports||[],costs:body.costs||[]})})
      .catch(reason=>{if(active)setError(reason instanceof Error?reason.message:"Unable to load statistics")})
      .finally(()=>{if(active)setLoading(false)});
    return()=>{active=false};
  },[]);

  const filteredProjects=data.projects.filter(project=>(projectFilter==="all"||project.id===projectFilter)&&(statusFilter==="all"||project.status===statusFilter)&&(superintendentFilter==="all"||project.superintendentId===superintendentFilter)&&(!dateFrom||project.targetStart>=dateFrom)&&(!dateTo||project.targetStart<=dateTo));
  const projectIds=new Set(filteredProjects.map(project=>project.id));
  const projectMap=new Map(data.projects.map(project=>[project.id,project]));
  const filteredTasks=data.tasks.filter(task=>projectIds.has(task.projectId));
  const filteredDocuments=data.documents.filter(document=>projectIds.has(document.projectId));
  const filteredReports=data.reports.filter(report=>projectIds.has(report.projectId)&&(!dateFrom||report.reportDate>=dateFrom)&&(!dateTo||report.reportDate<=dateTo));
  const filteredMilestones=data.milestones.filter(milestone=>projectIds.has(milestone.projectId));
  const filteredImports=data.imports.filter(item=>projectIds.has(item.projectId));
  const filteredCosts=data.costs.filter(cost=>projectIds.has(cost.projectId)&&(!dateFrom||cost.costDate>=dateFrom)&&(!dateTo||cost.costDate<=dateTo));
  const today=new Date().toISOString().slice(0,10);
  const totalJobValue=filteredProjects.reduce((sum,project)=>sum+project.replacementCost,0);
  const changeOrderImports=filteredImports.filter(item=>item.importType.toLowerCase().includes("change"));
  const estimateImports=filteredImports.filter(item=>item.importType.toLowerCase()==="estimate");
  const changeOrderValue=changeOrderImports.reduce((sum,item)=>sum+item.replacementCost,0);
  const baseEstimateValue=filteredProjects.reduce((sum,project)=>{
    const imported=estimateImports.filter(item=>item.projectId===project.id).reduce((total,item)=>total+item.replacementCost,0);
    const projectChanges=changeOrderImports.filter(item=>item.projectId===project.id).reduce((total,item)=>total+item.replacementCost,0);
    return sum+(imported||Math.max(0,project.replacementCost-projectChanges));
  },0);
  const scopeValue=filteredTasks.reduce((sum,task)=>sum+task.budget,0);
  const completedTasks=filteredTasks.filter(task=>task.status==="Complete").length;
  const openTasks=filteredTasks.length-completedTasks;
  const overdueTasks=filteredTasks.filter(task=>task.status!=="Complete"&&task.plannedFinish&&task.plannedFinish<today).length;
  const highPriority=filteredTasks.filter(task=>task.status!=="Complete"&&task.priority==="High").length;
  const taskCompletion=filteredTasks.length?completedTasks/filteredTasks.length*100:0;
  const activeProjects=filteredProjects.filter(project=>!/complete|closed|cancelled/i.test(project.status)).length;
  const unassignedProjects=filteredProjects.filter(project=>!project.superintendentId).length;
  const depreciation=filteredTasks.reduce((sum,task)=>sum+(task.depreciation||0),0);
  const actualCashValue=filteredProjects.reduce((sum,project)=>sum+project.actualCashValue,0);
  const productionBudget=totalJobValue*.7;
  const retainedValue=totalJobValue-productionBudget;
  const materialCosts=filteredCosts.filter(cost=>cost.costType==="Material").reduce((sum,cost)=>sum+cost.amount,0);
  const subcontractorCosts=filteredCosts.filter(cost=>cost.costType==="Subcontractor Bid").reduce((sum,cost)=>sum+cost.amount,0);
  const creditsApplied=Math.abs(filteredCosts.filter(cost=>cost.costType==="Credit").reduce((sum,cost)=>sum+cost.amount,0));
  const recordedCosts=filteredCosts.filter(cost=>cost.costType!=="Credit").reduce((sum,cost)=>sum+cost.amount,0);
  const remainingProductionBudget=productionBudget-recordedCosts;
  const costUtilization=productionBudget?recordedCosts/productionBudget*100:0;
  const projectedGrossSpread=totalJobValue-recordedCosts;
  const overBudgetProjects=filteredProjects.filter(project=>{const spent=filteredCosts.filter(cost=>cost.projectId===project.id&&cost.costType!=="Credit").reduce((sum,cost)=>sum+cost.amount,0);return spent>project.replacementCost*.7}).length;
  const averageCostPerProject=filteredProjects.length?recordedCosts/filteredProjects.length:0;
  const crewDays=filteredReports.reduce((sum,report)=>sum+report.crewCount,0);
  const averageCrew=filteredReports.length?crewDays/filteredReports.length:0;
  const issueReports=filteredReports.filter(report=>report.issues.trim()).length;
  const safetyFlags=filteredReports.filter(report=>!report.safetyClear).length;
  const completedMilestones=filteredMilestones.filter(milestone=>milestone.status==="Complete").length;
  const overdueMilestones=filteredMilestones.filter(milestone=>milestone.status!=="Complete"&&milestone.targetDate&&milestone.targetDate<today).length;
  const projectsWithoutReports=filteredProjects.filter(project=>!filteredReports.some(report=>report.projectId===project.id)).length;
  const averageDuration=filteredProjects.length?filteredProjects.reduce((sum,project)=>{
    const rows=filteredTasks.filter(task=>task.projectId===project.id&&task.plannedStart&&task.plannedFinish);
    if(!rows.length)return sum;
    const start=rows.map(task=>task.plannedStart).sort()[0];
    const finish=rows.map(task=>task.plannedFinish).sort().at(-1)||start;
    return sum+Math.max(1,Math.round((new Date(`${finish}T12:00:00`).getTime()-new Date(`${start}T12:00:00`).getTime())/86400000)+1);
  },0)/filteredProjects.length:0;
  const largestProject=[...filteredProjects].sort((a,b)=>b.replacementCost-a.replacementCost)[0];
  const assignedTaskCount=filteredTasks.filter(task=>task.assignedTo).length;
  const tradeCount=new Set(filteredTasks.map(task=>task.trade).filter(Boolean)).size;
  const documentBytes=filteredDocuments.reduce((sum,document)=>sum+document.size,0);
  const reportCoverage=filteredProjects.length?(filteredProjects.length-projectsWithoutReports)/filteredProjects.length*100:0;

  const metrics:Metric[]=[
    {id:"total-job-value",label:"Total job value",numeric:totalJobValue,value:money(totalJobValue),detail:"Base estimates plus change orders less customer credits",category:"Financial"},
    {id:"base-estimate-value",label:"Base estimate value",numeric:baseEstimateValue,value:money(baseEstimateValue),detail:`${estimateImports.length||filteredProjects.length} imported estimate${(estimateImports.length||filteredProjects.length)===1?"":"s"}`,category:"Financial"},
    {id:"change-order-value",label:"Change order value",numeric:changeOrderValue,value:money(changeOrderValue),detail:`${changeOrderImports.length} imported change order${changeOrderImports.length===1?"":"s"}`,category:"Financial"},
    {id:"production-budget",label:"Production budget · 70%",numeric:productionBudget,value:money(productionBudget),detail:"Superintendent field cost ceiling",category:"Financial"},
    {id:"recorded-costs",label:"Net recorded costs",numeric:recordedCosts,value:money(recordedCosts),detail:`${filteredCosts.length} material, subcontractor and credit entries`,category:"Financial"},
    {id:"material-costs",label:"Material costs",numeric:materialCosts,value:money(materialCosts),detail:"Materials recorded across selected jobs",category:"Financial"},
    {id:"subcontractor-costs",label:"Subcontractor bids",numeric:subcontractorCosts,value:money(subcontractorCosts),detail:"Committed and paid subcontractor costs",category:"Financial"},
    {id:"credits-applied",label:"Customer credits",numeric:creditsApplied,value:money(creditsApplied),detail:"Credits deducted from total job value",category:"Financial"},
    {id:"remaining-production-budget",label:"Remaining production budget",numeric:remainingProductionBudget,value:money(remainingProductionBudget),detail:"70% field budget less net recorded costs",category:"Financial"},
    {id:"cost-utilization",label:"Cost utilization",numeric:costUtilization,value:percent(costUtilization),detail:"Share of production budget committed or spent",category:"Financial"},
    {id:"projected-gross-spread",label:"Job value less recorded costs",numeric:projectedGrossSpread,value:money(projectedGrossSpread),detail:"Current job value remaining after recorded field costs",category:"Financial"},
    {id:"over-budget-projects",label:"Projects over production budget",numeric:overBudgetProjects,value:wholeNumber(overBudgetProjects),detail:"Jobs whose net costs exceed the 70% allowance",category:"Financial"},
    {id:"average-cost-per-project",label:"Average recorded cost per project",numeric:averageCostPerProject,value:money(averageCostPerProject),detail:"Mean net ledger cost for selected jobs",category:"Financial"},
    {id:"retained-value",label:"Retained · 30%",numeric:retainedValue,value:money(retainedValue),detail:"Overhead, risk and margin",category:"Financial"},
    {id:"actual-cash-value",label:"Actual cash value",numeric:actualCashValue,value:money(actualCashValue),detail:"Combined ACV across selected jobs",category:"Financial"},
    {id:"depreciation",label:"Recoverable depreciation",numeric:depreciation,value:money(depreciation),detail:"Depreciation recorded in imported scope",category:"Financial"},
    {id:"average-job-value",label:"Average job value",numeric:filteredProjects.length?totalJobValue/filteredProjects.length:0,value:money(filteredProjects.length?totalJobValue/filteredProjects.length:0),detail:"Mean value per selected project",category:"Financial"},
    {id:"largest-job",label:"Largest job",numeric:largestProject?.replacementCost||0,value:money(largestProject?.replacementCost||0),detail:largestProject?.name||"No project selected",category:"Financial"},
    {id:"average-change-order",label:"Average change order",numeric:changeOrderImports.length?changeOrderValue/changeOrderImports.length:0,value:money(changeOrderImports.length?changeOrderValue/changeOrderImports.length:0),detail:"Average imported change order value",category:"Financial"},
    {id:"project-count",label:"Projects",numeric:filteredProjects.length,value:wholeNumber(filteredProjects.length),detail:"Projects matching current filters",category:"Projects"},
    {id:"active-projects",label:"Active projects",numeric:activeProjects,value:wholeNumber(activeProjects),detail:"Excludes completed, closed and cancelled",category:"Projects"},
    {id:"unassigned-projects",label:"Unassigned projects",numeric:unassignedProjects,value:wholeNumber(unassignedProjects),detail:"Projects without a superintendent",category:"Projects"},
    {id:"estimates-imported",label:"Estimates imported",numeric:estimateImports.length,value:wholeNumber(estimateImports.length),detail:"Base estimate PDFs included in scope",category:"Projects"},
    {id:"change-orders",label:"Change orders",numeric:changeOrderImports.length,value:wholeNumber(changeOrderImports.length),detail:"Change orders included in job value",category:"Projects"},
    {id:"documents",label:"Stored documents",numeric:filteredDocuments.length,value:wholeNumber(filteredDocuments.length),detail:"Estimates, bids, receipts, photos and files",category:"Projects"},
    {id:"document-storage",label:"Document storage",numeric:documentBytes,value:storageSize(documentBytes),detail:"Files stored across selected projects",category:"Projects"},
    {id:"scope-value",label:"Imported scope value",numeric:scopeValue,value:money(scopeValue),detail:"Total value of scope line items",category:"Production"},
    {id:"scope-items",label:"Scope items",numeric:filteredTasks.length,value:wholeNumber(filteredTasks.length),detail:"Estimate and change order line items",category:"Production"},
    {id:"completed-tasks",label:"Completed scope items",numeric:completedTasks,value:wholeNumber(completedTasks),detail:"Tasks marked complete",category:"Production"},
    {id:"task-completion",label:"Task completion",numeric:taskCompletion,value:percent(taskCompletion),detail:`${completedTasks} of ${filteredTasks.length} scope items complete`,category:"Production"},
    {id:"open-tasks",label:"Open scope items",numeric:openTasks,value:wholeNumber(openTasks),detail:"Not started or in progress",category:"Production"},
    {id:"overdue-tasks",label:"Overdue scope items",numeric:overdueTasks,value:wholeNumber(overdueTasks),detail:"Past planned finish and not complete",category:"Production"},
    {id:"high-priority",label:"High-priority open items",numeric:highPriority,value:wholeNumber(highPriority),detail:"Open tasks marked high priority",category:"Production"},
    {id:"assigned-tasks",label:"Assigned scope items",numeric:assignedTaskCount,value:wholeNumber(assignedTaskCount),detail:"Tasks with a field assignment",category:"Production"},
    {id:"active-trades",label:"Trades represented",numeric:tradeCount,value:wholeNumber(tradeCount),detail:"Unique trades in selected scope",category:"Production"},
    {id:"average-duration",label:"Average scheduled duration",numeric:averageDuration,value:`${averageDuration.toFixed(1)} days`,detail:"Calendar span from first to last trade",category:"Production"},
    {id:"field-reports",label:"Daily reports",numeric:filteredReports.length,value:wholeNumber(filteredReports.length),detail:"Submitted within the selected period",category:"Field operations"},
    {id:"report-coverage",label:"Report coverage",numeric:reportCoverage,value:percent(reportCoverage),detail:"Projects with at least one daily report",category:"Field operations"},
    {id:"crew-days",label:"Recorded crew-days",numeric:crewDays,value:wholeNumber(crewDays),detail:"Sum of reported onsite crew counts",category:"Field operations"},
    {id:"average-crew",label:"Average onsite crew",numeric:averageCrew,value:averageCrew.toFixed(1),detail:"Average crew per submitted report",category:"Field operations"},
    {id:"issue-reports",label:"Reports with issues",numeric:issueReports,value:wholeNumber(issueReports),detail:"Reports containing blockers or decisions",category:"Field operations"},
    {id:"projects-without-reports",label:"Projects without reports",numeric:projectsWithoutReports,value:wholeNumber(projectsWithoutReports),detail:"Selected jobs with no report in period",category:"Field operations"},
    {id:"safety-flags",label:"Safety flags",numeric:safetyFlags,value:wholeNumber(safetyFlags),detail:"Reports requiring safety review",category:"Safety & milestones"},
    {id:"milestones",label:"Milestones",numeric:filteredMilestones.length,value:wholeNumber(filteredMilestones.length),detail:"Generated and custom project milestones",category:"Safety & milestones"},
    {id:"completed-milestones",label:"Completed milestones",numeric:completedMilestones,value:wholeNumber(completedMilestones),detail:"Milestones marked complete",category:"Safety & milestones"},
    {id:"overdue-milestones",label:"Overdue milestones",numeric:overdueMilestones,value:wholeNumber(overdueMilestones),detail:"Past target date and not complete",category:"Safety & milestones"},
  ];

  const groupPoints=(pairs:Array<[string,number]>,currency=false,chronological=false)=>{
    const grouped=new Map<string,number>();
    pairs.forEach(([label,value])=>grouped.set(label||"Unspecified",(grouped.get(label||"Unspecified")||0)+value));
    const rows=[...grouped.entries()].map(([label,value])=>({label,value,formatted:currency?money(value):wholeNumber(value)}));
    return chronological?rows.sort((a,b)=>a.label.localeCompare(b.label)):rows.sort((a,b)=>b.value-a.value);
  };
  const chartDatasets=[
    {id:"value-project",label:"Job value by project",points:groupPoints(filteredProjects.map(project=>[project.name,project.replacementCost]),true)},
    {id:"budget-project",label:"70% production budget by project",points:groupPoints(filteredProjects.map(project=>[project.name,project.replacementCost*.7]),true)},
    {id:"costs-project",label:"Net recorded costs by project",points:groupPoints(filteredCosts.filter(cost=>cost.costType!=="Credit").map(cost=>[projectMap.get(cost.projectId)?.name||cost.projectId,cost.amount]),true)},
    {id:"remaining-project",label:"Remaining production budget by project",points:groupPoints(filteredProjects.map(project=>{const spent=filteredCosts.filter(cost=>cost.projectId===project.id&&cost.costType!=="Credit").reduce((sum,cost)=>sum+cost.amount,0);return [project.name,project.replacementCost*.7-spent]}),true)},
    {id:"costs-trade",label:"Net recorded costs by trade",points:groupPoints(filteredCosts.filter(cost=>cost.costType!=="Credit").map(cost=>[cost.trade||"General / Unassigned",cost.amount]),true)},
    {id:"costs-type",label:"Costs and credits by type",points:groupPoints(filteredCosts.map(cost=>[cost.costType,Math.abs(cost.amount)]),true)},
    {id:"change-order-project",label:"Change order value by project",points:groupPoints(changeOrderImports.map(item=>[projectMap.get(item.projectId)?.name||item.projectId,item.replacementCost]),true)},
    {id:"trade-value",label:"Scope value by trade",points:groupPoints(filteredTasks.map(task=>[task.trade,task.budget]),true)},
    {id:"superintendent-value",label:"Job value by superintendent",points:groupPoints(filteredProjects.map(project=>[superintendentName(project.superintendentId),project.replacementCost]),true)},
    {id:"project-status",label:"Projects by status",points:groupPoints(filteredProjects.map(project=>[project.status,1]))},
    {id:"loss-type",label:"Projects by loss type",points:groupPoints(filteredProjects.map(project=>[project.lossType,1]))},
    {id:"task-status",label:"Scope items by status",points:groupPoints(filteredTasks.map(task=>[task.status,1]))},
    {id:"reports-project",label:"Daily reports by project",points:groupPoints(filteredReports.map(report=>[projectMap.get(report.projectId)?.name||report.projectId,1]))},
    {id:"milestone-status",label:"Milestones by status",points:groupPoints(filteredMilestones.map(milestone=>[milestone.status,1]))},
    {id:"document-type",label:"Documents by type",points:groupPoints(filteredDocuments.map(document=>[document.category,1]))},
    {id:"monthly-start-value",label:"Job value by target-start month",points:groupPoints(filteredProjects.map(project=>[project.targetStart?.slice(0,7)||"Unscheduled",project.replacementCost]),true,true)},
  ];
  const selectedMetricRows=metrics.filter(metric=>selectedMetrics.includes(metric.id));
  const activeChart=chartDatasets.find(dataset=>dataset.id===chartDatasetId)||chartDatasets[0];
  const statusOptions=[...new Set(data.projects.map(project=>project.status))].sort();
  const categories=[...new Set(metrics.map(metric=>metric.category))];

  const toggleMetric=(id:string)=>{setTemplate("custom");setSelectedMetrics(current=>current.includes(id)?current.filter(metricId=>metricId!==id):[...current,id])};
  const applyTemplate=(value:string)=>{setTemplate(value);if(value==="all")setSelectedMetrics(metrics.map(metric=>metric.id));else if(TEMPLATES[value])setSelectedMetrics(TEMPLATES[value])};
  const clearFilters=()=>{setProjectFilter("all");setStatusFilter("all");setSuperintendentFilter("all");setDateFrom("");setDateTo("")};
  const runReport=async()=>{
    if(!selectedMetricRows.length){setError("Select at least one metric before running the report.");return}
    setRunning(true);setError("");
    try{
      const filterSummary=[projectFilter==="all"?"All projects":`Project: ${projectMap.get(projectFilter)?.name||projectFilter}`,statusFilter==="all"?"All statuses":`Status: ${statusFilter}`,superintendentFilter==="all"?"All superintendents":`Superintendent: ${superintendentName(superintendentFilter)}`,dateFrom?`From: ${dateFrom}`:"All start dates",dateTo?`Through: ${dateTo}`:"No end date"];
      const projectRows=filteredProjects.map(project=>{const rows=filteredTasks.filter(task=>task.projectId===project.id);const complete=rows.filter(task=>task.status==="Complete").length;const projectCost=filteredCosts.filter(cost=>cost.projectId===project.id&&cost.costType!=="Credit").reduce((sum,cost)=>sum+cost.amount,0);return {name:project.name,address:project.address,projectManager:projectManagerNames(project.projectManagers),status:project.status,superintendent:superintendentName(project.superintendentId),value:money(project.replacementCost),productionBudget:money(project.replacementCost*.7),costs:money(projectCost),remaining:money(project.replacementCost*.7-projectCost),completion:percent(rows.length?complete/rows.length*100:0),reports:filteredReports.filter(report=>report.projectId===project.id).length}});
      const response=await fetch("/api/statistics",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({title:reportTitle,filters:filterSummary,metrics:selectedMetricRows.map(metric=>({label:metric.label,value:metric.value,detail:metric.detail,category:metric.category})),chart:{title:activeChart.label,type:chartType,points:activeChart.points},projects:projectRows})});
      if(!response.ok){const body=await response.json().catch(()=>({}));throw new Error(body.error||"Unable to generate PDF report")}
      const blob=await response.blob();const url=URL.createObjectURL(blob);const anchor=document.createElement("a");anchor.href=url;anchor.download=`${reportTitle.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")||"rpm-statistics-report"}.pdf`;document.body.appendChild(anchor);anchor.click();anchor.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1500);flash("Statistics PDF generated");
    }catch(reason){setError(reason instanceof Error?reason.message:"Unable to generate PDF report")}finally{setRunning(false)}
  };

  if(loading)return <div className="statistics-loading"><span/><strong>Building company statistics…</strong><p>Collecting estimate, scope, schedule and field records.</p></div>;
  return <>
    <div className="page-title"><div><div className="eyebrow">Business intelligence</div><h1>Statistics & reports</h1><p>Select the metrics that matter, build a visual, and run a branded PDF report.</p></div><button className="primary" onClick={runReport} disabled={running||!selectedMetricRows.length}>{running?"Generating PDF…":"Run PDF report"}<span>↗</span></button></div>
    <section className="statistics-filter panel"><div className="statistics-filter-heading"><div><h2>Report scope</h2><p>Every metric and chart below updates from these filters.</p></div><button className="text-button" onClick={clearFilters}>Clear filters</button></div><div className="statistics-filter-grid"><label><span>PROJECT</span><select className="text-input" value={projectFilter} onChange={event=>setProjectFilter(event.target.value)}><option value="all">All projects</option>{data.projects.map(project=><option key={project.id} value={project.id}>{project.name}</option>)}</select></label><label><span>STATUS</span><select className="text-input" value={statusFilter} onChange={event=>setStatusFilter(event.target.value)}><option value="all">All statuses</option>{statusOptions.map(status=><option key={status}>{status}</option>)}</select></label><label><span>SUPERINTENDENT</span><select className="text-input" value={superintendentFilter} onChange={event=>setSuperintendentFilter(event.target.value)}><option value="all">All superintendents</option>{SUPERINTENDENTS.map(superintendent=><option key={superintendent.id} value={superintendent.id}>{superintendent.name}</option>)}</select></label><label><span>START FROM</span><input className="text-input" type="date" value={dateFrom} onChange={event=>setDateFrom(event.target.value)}/></label><label><span>START THROUGH</span><input className="text-input" type="date" value={dateTo} onChange={event=>setDateTo(event.target.value)}/></label></div></section>
    {error&&<p className="statistics-error">{error}</p>}
    <section className="statistics-summary"><div><span>PROJECTS IN VIEW</span><strong>{filteredProjects.length}</strong><small>{activeProjects} active</small></div><div><span>TOTAL JOB VALUE</span><strong>{money(totalJobValue)}</strong><small>{money(changeOrderValue)} in change orders</small></div><div><span>PRODUCTION BUDGET REMAINING</span><strong>{money(remainingProductionBudget)}</strong><small>{money(recordedCosts)} in net recorded costs</small></div><div><span>REPORT METRICS</span><strong>{selectedMetricRows.length}</strong><small>{metrics.length} available</small></div></section>
    <div className="statistics-layout"><div className="statistics-main">
      <section className="panel statistics-selected"><div className="statistics-section-heading"><div><span>SELECTED METRICS</span><h2>Your report dashboard</h2><p>Click any card in the metric library to add or remove it.</p></div><label><span>REPORT TEMPLATE</span><select className="text-input" value={template} onChange={event=>applyTemplate(event.target.value)}><option value="executive">Executive snapshot</option><option value="financial">Financial performance</option><option value="production">Production & schedule</option><option value="field">Field, safety & milestones</option><option value="all">All metrics</option><option value="custom" disabled>Custom selection</option></select></label></div>{selectedMetricRows.length?<div className="statistics-metric-grid">{selectedMetricRows.map(metric=><article key={metric.id}><button onClick={()=>toggleMetric(metric.id)} aria-label={`Remove ${metric.label}`}>×</button><span>{metric.category}</span><h3>{metric.label}</h3><strong>{metric.value}</strong><p>{metric.detail}</p></article>)}</div>:<div className="statistics-selection-empty"><span>＋</span><strong>Choose report metrics</strong><p>Select cards from the library to build this dashboard.</p></div>}</section>
      <section className="panel statistics-chart-panel"><div className="statistics-section-heading chart-heading"><div><span>CHART BUILDER</span><h2>{activeChart.label}</h2><p>Use any chart style, then include it automatically in the PDF report.</p></div><div className="chart-controls"><label><span>DATASET</span><select className="text-input" value={chartDatasetId} onChange={event=>setChartDatasetId(event.target.value)}>{chartDatasets.map(dataset=><option key={dataset.id} value={dataset.id}>{dataset.label}</option>)}</select></label><label><span>VISUAL</span><select className="text-input" value={chartType} onChange={event=>setChartType(event.target.value as ChartType)}><option value="bar">Bar graph</option><option value="donut">Pie / donut chart</option><option value="line">Line graph</option><option value="table">Data table</option></select></label></div></div><StatisticsChart points={activeChart.points} type={chartType}/></section>
      <section className="panel statistics-project-table"><div className="statistics-section-heading"><div><span>PROJECT REGISTER</span><h2>Project performance</h2><p>The same job-by-job register is included in your PDF.</p></div></div><div className="statistics-project-head"><span>PROJECT</span><span>STATUS</span><span>SUPERINTENDENT</span><span>JOB VALUE</span><span>70% BUDGET</span><span>COSTS</span><span>REMAINING</span><span>COMPLETE</span><span>REPORTS</span></div>{filteredProjects.map(project=>{const rows=filteredTasks.filter(task=>task.projectId===project.id);const complete=rows.filter(task=>task.status==="Complete").length;const projectCost=filteredCosts.filter(cost=>cost.projectId===project.id&&cost.costType!=="Credit").reduce((sum,cost)=>sum+cost.amount,0);return <div className="statistics-project-row" key={project.id}><span><strong>{project.name}</strong><small>{project.address}</small></span><span><em>{project.status}</em></span><span>{superintendentName(project.superintendentId)}</span><span><strong>{money(project.replacementCost)}</strong></span><span>{money(project.replacementCost*.7)}</span><span>{money(projectCost)}</span><span><strong>{money(project.replacementCost*.7-projectCost)}</strong></span><span>{percent(rows.length?complete/rows.length*100:0)}</span><span>{filteredReports.filter(report=>report.projectId===project.id).length}</span></div>})}{!filteredProjects.length&&<div className="statistics-table-empty">No projects match the current filters.</div>}</section>
    </div><aside className="statistics-library panel"><div className="statistics-library-top"><span>METRIC LIBRARY</span><h2>{metrics.length} available metrics</h2><p>Choose everything leadership, operations and field teams need to see.</p><div><button onClick={()=>{setTemplate("all");setSelectedMetrics(metrics.map(metric=>metric.id))}}>Select all</button><button onClick={()=>{setTemplate("custom");setSelectedMetrics([])}}>Clear all</button></div></div>{categories.map(category=><section key={category}><h3>{category}</h3>{metrics.filter(metric=>metric.category===category).map(metric=>{const selected=selectedMetrics.includes(metric.id);return <button key={metric.id} className={selected?"metric-option selected":"metric-option"} onClick={()=>toggleMetric(metric.id)} aria-pressed={selected}><span>{selected?"✓":""}</span><div><strong>{metric.label}</strong><small>{metric.value} · {metric.detail}</small></div></button>})}</section>)}<div className="report-name-box"><label><span>PDF REPORT TITLE</span><input className="text-input" value={reportTitle} onChange={event=>setReportTitle(event.target.value)} maxLength={100}/></label><button className="primary wide" onClick={runReport} disabled={running||!selectedMetricRows.length}>{running?"Generating PDF…":`Run report · ${selectedMetricRows.length} metrics`}</button></div></aside></div>
  </>;
}
