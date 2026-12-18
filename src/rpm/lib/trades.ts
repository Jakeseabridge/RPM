export const XACTIMATE_TRADE_MAP:Record<string,string>={
  ACC:"General Conditions",APP:"Appliances",CAB:"Cabinets",CLN:"Cleaning",CON:"Demo",CTR:"Countertops",
  DMO:"Demo",DOR:"Trim",DRY:"Drywall",ELE:"Electrical Rough-In",FCV:"Flooring",FCW:"Flooring",
  FNC:"Trim",FNH:"Trim",FRM:"Framing",HVC:"HVAC Rough-In",INS:"Insulation",LIT:"Electrical Finish",
  MAS:"Structural",PNT:"Prime / Paint",PLM:"Plumbing Rough-In",RFG:"Roofing / Exterior",SDG:"Roofing / Exterior",STL:"Structural",
  TIL:"Tile",WDS:"Roofing / Exterior",WDW:"Roofing / Exterior",WTR:"Demo",
};

const GENERIC_TRADES=/^(?:general|gen|general conditions|other|misc(?:ellaneous)?|reconstruction|repairs?)$/i;

export function inferTradeFromDescription(description:string){
  const value=description.toLowerCase();
  if(/final inspection|certificate of occupancy/.test(value))return "Final Inspection";
  if(/inspection|permit inspection/.test(value))return "Inspections";
  if(/touch.?up|punch list|callback/.test(value))return "Touchups";
  if(/water extraction|mitigation|dehumid|air mover|containment|antimicrobial|moisture/.test(value))return "Demo";
  if(/content|pack.?out|pack.?back|manipulat|move (?:out|in)|storage/.test(value))return "Demo";
  if(/concrete|slab|asphalt|masonry|brick|block|mortar|foundation|structural steel|beam/.test(value))return "Structural";
  if(/frame|framing|stud|lumber|sheathing|osb|joist|rafter|truss|structural steel|beam/.test(value))return "Framing";
  if(/roof|shingle|underlayment|flashing|gutter|downspout|siding|stucco|soffit|fascia|exterior cladding|window|glazing/.test(value))return "Roofing / Exterior";
  if(/electric|outlet|receptacle|switch|breaker|wiring|junction|light fixture|ceiling fan|smoke detector/.test(value))return /fixture|device|cover|trim|ceiling fan|smoke detector/.test(value)?"Electrical Finish":"Electrical Rough-In";
  if(/hvac|furnace|duct|air condition|thermostat|register|vent cover|heat pump/.test(value))return /thermostat|register|grille|vent cover|trim/.test(value)?"HVAC Finish":"HVAC Rough-In";
  if(/plumb|toilet|faucet|sink|tub|shower valve|water heater|supply line|drain/.test(value))return /toilet|faucet|sink|fixture|trim|reset|shower head/.test(value)?"Plumbing Finish":"Plumbing Rough-In";
  if(/insulat|batt insulation|blown insulation/.test(value))return "Insulation";
  if(/drywall|gypsum|sheetrock|texture|joint compound|tape joint/.test(value))return "Drywall";
  if(/cabinet|vanity|toe kick|cabinetry/.test(value))return "Cabinetry";
  if(/countertop|counter top|solid surface|quartz|granite/.test(value))return "Countertops";
  if(/paint|primer|prime |seal(?:er|ing)|stain|wall coating/.test(value))return "Prime / Paint";
  if(/ceramic tile|porcelain tile|backsplash|shower tile|tile floor|tile wall|grout/.test(value))return "Tile";
  if(/floor|carpet|pad(?:ding)?|vinyl|laminate|hardwood|wood plank|lvp|base shoe/.test(value))return "Flooring";
  if(/baseboard|casing|crown mold|moulding|trim|finish carp|millwork|chair rail|shelving|door|door slab|door unit|bifold|pocket door/.test(value))return "Trim";
  if(/lockset|door knob|hinge|hardware|towel bar|toilet paper holder/.test(value))return "Trim";
  if(/appliance|refrigerator|range|oven|dishwasher|microwave|garbage disposal/.test(value))return "Appliances";
  if(/clean|janitorial|final cleanup/.test(value))return "Cleaning";
  if(/demol|tear.?out|debris|haul|dumpster|remove and dispose/.test(value))return "Demo";
  return "General Conditions";
}

export function classifyTrade(category:string|undefined,trade:string|undefined,description:string){
  const code=(category||"").trim().toUpperCase();
  const supplied=(trade||"").trim();const mep=code==="PLM"||/^Plumbing(?: Rough-In| Finish)?$/i.test(supplied)?"Plumbing":code==="ELE"||code==="LIT"||/^Electrical(?: Rough-In| Finish)?$/i.test(supplied)?"Electrical":code==="HVC"||/^HVAC(?: Rough-In| Finish)?$/i.test(supplied)?"HVAC":"";
  if(mep){const inferred=inferTradeFromDescription(description);return inferred.startsWith(mep)?inferred:`${mep} Rough-In`}
  if(XACTIMATE_TRADE_MAP[code])return XACTIMATE_TRADE_MAP[code];
  if(supplied&&!GENERIC_TRADES.test(supplied)&&!/^[A-Z]{2,4}$/.test(supplied))return supplied;
  return inferTradeFromDescription(description);
}
