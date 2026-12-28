export const PROJECT_MANAGERS=[
  {id:"freddie-solari",name:"Freddie Solari",role:"Operations Manager"},
  {id:"david-mensonides",name:"David Mensonides",role:"Senior Project Manager"},
  {id:"jacob-seabridge",name:"Jacob Seabridge",role:"Project Manager"},
  {id:"alice-deberry",name:"Alice DeBerry",role:"Mitigation Manager"},
  {id:"tina-jones",name:"Tina Jones",role:"Junior Project Manager"},
] as const;

export const projectManagerName=(id:string)=>PROJECT_MANAGERS.find(manager=>manager.id===id)?.name||id;
export const projectManagerRole=(id:string)=>PROJECT_MANAGERS.find(manager=>manager.id===id)?.role||"Project Manager";
export const projectManagerIdForDisplayName=(name:string)=>{const normalized=name.toLowerCase().replace(/[^a-z]/g,"");return PROJECT_MANAGERS.find(manager=>{const candidate=manager.name.toLowerCase().replace(/[^a-z]/g,"");return normalized===candidate||normalized.includes(candidate)||candidate.includes(normalized)})?.id||""};
export const projectManagerNames=(value:unknown)=>{
  let ids:string[]=[];
  if(Array.isArray(value))ids=value.map(String);
  else if(typeof value==="string"){
    try{const parsed=JSON.parse(value);if(Array.isArray(parsed))ids=parsed.map(String)}
    catch{ids=value.split(",").map(item=>item.trim()).filter(Boolean)}
  }
  return ids.map(projectManagerName).filter(Boolean).join(" / ")||"Unassigned";
};
