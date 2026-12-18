export type CarrierReference = {
  id: string;
  label: string;
  detail: string;
  url: string;
};

type CarrierKey = "nationwide" | "aaa" | "mercury" | "state-farm";

type Topic =
  | "overview"
  | "estimate"
  | "documentation"
  | "supplement"
  | "mitigation"
  | "contractor"
  | "depreciation"
  | "code"
  | "unpublished";

type CarrierProfile = {
  name: string;
  scope: string;
  references: CarrierReference[];
  guidance: Record<Exclude<Topic, "unpublished">, string>;
};

export type CarrierGuidelineResult = {
  answer: string;
  references: CarrierReference[];
  liveLookupRecommended: boolean;
};

export const CARRIER_GUIDELINES_CHECKED_ON = "July 29, 2026";

const profiles: Record<CarrierKey, CarrierProfile> = {
  nationwide: {
    name: "Nationwide",
    scope:
      "Nationwide-affiliated property policies; policy language, state law, assigned adjuster direction, and program rules control the individual claim.",
    references: [
      {
        id: "nationwide-property-claims",
        label: "Nationwide — Property Claims",
        detail: "Claim tracking, estimates, repairs, photos, and document uploads",
        url: "https://www.nationwide.com/personal/insurance/claims/property-claims/",
      },
      {
        id: "nationwide-filing-home-claims",
        label: "Nationwide — Filing a Homeowners Claim",
        detail: "Damage documentation, temporary repairs, and expense records",
        url: "https://www.nationwide.com/lc/resources/home/articles/filing-homeowners-insurance-claims",
      },
      {
        id: "nationwide-property-glossary",
        label: "Nationwide — Property Insurance Glossary",
        detail: "ACV, replacement cost, and increased-cost definitions",
        url: "https://www.nationwide.com/lc/resources/home/articles/property-insurance-definitions-glossary",
      },
    ],
    guidance: {
      overview:
        "Document the loss before permanent repairs, protect the property from further damage when safe, retain expense records, and upload supporting photos and documents through the claim. Nationwide says estimates, repair status, and payment summaries can be reviewed in its claim tracker.",
      estimate:
        "Prepare a room-by-room, line-item estimate supported by photos and documents. Nationwide’s public property-claim page confirms that estimates and repairs are reviewed in the claim record, but it does not publish a universal required estimating platform, price list, O&P formula, or line-item allowance.",
      documentation:
        "Create a damage inventory and photograph the loss before repairs. Keep contact notes, temporary-repair records, invoices, receipts, and supporting documents; Nationwide allows photos and documents to be uploaded after the claim is submitted.",
      supplement:
        "Nationwide’s public property pages do not publish one contractor supplement checklist. Submit newly discovered or omitted covered damage to the assigned claims associate with a revised itemized estimate, photos, measurements, and invoices, and obtain claim-specific approval before proceeding with disputed additional work.",
      mitigation:
        "Secure the property and make safe temporary repairs to prevent further damage. Photograph conditions first when possible and retain itemized records and receipts. Confirm the scope of non-emergency mitigation with the claims associate.",
      contractor:
        "The public materials direct active-claim questions to the assigned claims associate. Nationwide Private Client describes its repair network as optional; contractor and program requirements should be confirmed for the specific Nationwide underwriting company and claim.",
      depreciation:
        "Nationwide defines actual cash value as replacement cost minus diminished value from age, use, or wear, and replacement cost as replacing damaged property new without depreciation. Whether depreciation is recoverable, and the deadline and proof required, depend on the policy and claim.",
      code:
        "Nationwide describes ordinance or law coverage as coverage that may help pay to rebuild to current codes and defines increased cost of construction as added rebuilding cost required by local law. Include the cited code requirement, permit or official documentation, quantity, and cost, then confirm the policy’s coverage and limit.",
    },
  },
  aaa: {
    name: "AAA",
    scope:
      "AAA is not one nationwide underwriting company. This library uses public Auto Club Enterprises and CSAA Insurance Group homeowner-claim material; the member’s club, insurer, state, policy, and assigned representative control.",
    references: [
      {
        id: "aaa-supplements",
        label: "AAA — Home Claim Supplements",
        detail: "Additional or hidden damage and estimate differences",
        url: "https://www.ace.aaa.com/insurance/claims/home-insurance-claims/supplements.html",
      },
      {
        id: "aaa-home-claims-process",
        label: "AAA — Home Claims Process",
        detail: "Documentation, estimate review, repairs, and depreciation",
        url: "https://www.ace.aaa.com/insurance/claims/home-insurance-claims/home-claims-process.html",
      },
      {
        id: "aaa-recovery-guide",
        label: "CSAA Insurance Group — Help Is Here",
        detail: "Rebuild estimates, contractors, code upgrades, and records",
        url: "https://csaa-insurance.aaa.com/content/dam/aaa-ie/general/cat/Help%20is%20here%20Final_8_20.pdf",
      },
    ],
    guidance: {
      overview:
        "Document damaged property with photos or video, preserve damaged materials when possible, review the covered repair scope, and contact the AAA claims representative before incurring costs beyond the AAA estimate. After repair or replacement, submit receipts within the policy deadline when recoverable depreciation applies.",
      estimate:
        "AAA says its representative reviews the covered repair scope and that the repair/rebuild estimate is based on the home’s pre-loss condition and standard local repair costs. A contractor should bid the same covered scope. The public material does not establish a universal estimating platform, price list, O&P formula, or line-item allowance for every AAA-affiliated insurer.",
      documentation:
        "Provide the loss date and cause, a damaged-property inventory, photos or video, supporting records, and—when possible—the actual damaged items or material for inspection. Retain contractor estimates, contracts, invoices, receipts, and payment records.",
      supplement:
        "AAA expressly says a supplement is an additional payment beyond the original claim payment. If the contractor cannot complete the covered work for the AAA estimate or finds hidden damage, contact the claims representative immediately before incurring additional costs or making further repairs. Expect the contractor and representative to reconcile covered estimate differences; a reinspection may be required.",
      mitigation:
        "AAA recommends urgent repairs or emergency services when needed to prevent further damage. Photograph or video the conditions first when possible, retain the damaged material for inspection, document the emergency work, and contact the claims representative.",
      contractor:
        "The insured may select a contractor. Auto Club Enterprises also offers an optional Contractor Connection referral network with screened contractors and a workmanship warranty. Confirm availability and any program-specific estimate workflow with the assigned representative.",
      depreciation:
        "AAA’s public claim process says receipts must be provided within the policy’s time limits after repair or replacement for payment of recoverable depreciation when applicable. The CSAA guide defines ACV as replacement cost minus depreciation. The policy and representative determine what is recoverable and the deadline.",
      code:
        "The CSAA recovery guide directs customers to discuss required code upgrades with the claims representative. Estimate code work separately and support it with the adopted code section, permit or building-official requirement, quantity, and cost; coverage and limits are policy-specific.",
    },
  },
  mercury: {
    name: "Mercury Insurance",
    scope:
      "Mercury residence-property claims; the issued policy, state, cause of loss, assigned adjuster, and any written claim instructions control.",
    references: [
      {
        id: "mercury-home-claim-process",
        label: "Mercury — Homeowners Claim Process",
        detail: "Documentation, adjuster review, estimates, settlement, and disputes",
        url: "https://www.mercuryinsurance.com/resources/basics-101/how-does-the-home-insurance-claim-process-work.html",
      },
      {
        id: "mercury-residence-claims",
        label: "Mercury — Residence and Property Claims",
        detail: "Loss reporting, inventory, photos, temporary repairs, and receipts",
        url: "https://www.mercuryinsurance.com/claims/residence-claim.html",
      },
      {
        id: "mercury-acv-rcv",
        label: "Mercury — Actual Cash Value vs. Replacement Cost",
        detail: "Public explanation of ACV and replacement-cost concepts",
        url: "https://www.mercuryinsurance.com/resources/home/actual-cash-value-vs.-replacement-cost--do-you-know-the-difference.html",
      },
    ],
    guidance: {
      overview:
        "Document the damage thoroughly, inventory damaged property, protect the property from further damage, retain itemized receipts, and work with the assigned adjuster. Mercury says the adjuster reviews policy terms, inspects damage, and uses the report plus contractor or professional estimates to calculate repair or replacement cost.",
      estimate:
        "Provide a detailed estimate that identifies the damaged area, repair or replacement operation, quantities, labor, materials, and supporting evidence. Mercury’s public material says contractor estimates may be used with the adjuster’s report, but it does not publish a universal estimating platform, price list, O&P formula, or line-item allowance.",
      documentation:
        "Submit extensive photos or video, a room-by-room inventory, proof of purchase when available, contractor estimates, receipts, and any required police or specialist reports. Do not dispose of damaged items before the carrier has had an opportunity to evaluate them.",
      supplement:
        "Mercury’s public homeowner guidance says a disagreement over claim amount may require additional evidence such as an independent repair estimate, damage photos, or receipts. It does not publish one universal contractor supplement checklist, so send a revised itemized estimate and evidence to the assigned adjuster and obtain claim-specific direction before disputed extra work.",
      mitigation:
        "When safe, make temporary repairs and protect the property from further damage. Photograph conditions, preserve damaged items, and keep itemized receipts. Promptly notify the assigned adjuster of emergency work and any resulting scope.",
      contractor:
        "Mercury’s public process contemplates estimates from contractors or other professionals and payment to the insured or, in some cases, a service provider. Contractor-selection and any preferred-program requirements should be confirmed with the assigned adjuster.",
      depreciation:
        "Mercury publicly distinguishes actual cash value from replacement cost, but payment basis, depreciation, recoverability, proof, and deadlines are governed by the issued policy and claim. Confirm those items before representing depreciation as recoverable.",
      code:
        "Mercury does not publish a universal property-estimate code-upgrade checklist on the reviewed public claim pages. Separate code-required work from like-kind repair, cite the adopted code or official requirement, attach permit documentation, and confirm ordinance-or-law coverage and limits with the adjuster.",
    },
  },
  "state-farm": {
    name: "State Farm",
    scope:
      "State Farm home and property claims; policy language, state, assigned claim handler, and Select Service or other program instructions control.",
    references: [
      {
        id: "state-farm-home-claims",
        label: "State Farm — Home & Property Claims",
        detail: "Documentation, investigation, contractors, invoices, and settlement",
        url: "https://www.statefarm.com/claims/home-and-property",
      },
      {
        id: "state-farm-roof-claims",
        label: "State Farm — Roof Claims",
        detail: "Required detail for a roof repair estimate",
        url: "https://www.statefarm.com/claims/home-and-property/roof-claims",
      },
      {
        id: "state-farm-select-service",
        label: "State Farm — Select Service Home Repair Program",
        detail: "Voluntary network estimate review and payment workflows",
        url: "https://www.statefarm.com/claims/home-and-property/select-service",
      },
      {
        id: "state-farm-replacement-cost",
        label: "State Farm — Replacement Cost vs. Market Value",
        detail: "ACV, RCV, depreciation, and code-coverage concepts",
        url: "https://www.statefarm.com/simple-insights/residence/replacement-cost-vs-market-value",
      },
    ],
    guidance: {
      overview:
        "Document damage with photos and notes, mitigate further damage, cooperate with the claim handler’s investigation, and submit repair contracts and invoices when applicable. State Farm determines coverage and covered damage cost from the claim and policy details.",
      estimate:
        "Use a detailed written or digital estimate. State Farm’s public roof guidance specifically calls for all material quantities—including vents and flashing—labor charges, work specifications, approximate start and completion dates, payment procedures, permits when applicable, and warranty details. Its public material does not establish a universal O&P formula or approval rule for every property estimate.",
      documentation:
        "Photograph and describe damage, retain measurements and itemized estimate support, document mitigation, and submit contracts and invoices when applicable. For roof work, include material quantities, labor, specifications, dates, payment terms, permits, and warranty details.",
      supplement:
        "State Farm’s reviewed public homeowner pages do not publish a universal contractor supplement checklist. Submit omitted or newly discovered covered damage to the claim handler with a revised itemized estimate, photos, measurements, invoices, and the reason the original scope was insufficient; follow any assignment or Select Service instructions before disputed extra work.",
      mitigation:
        "Take reasonable steps to mitigate further damage and document the conditions and work. State Farm’s voluntary Select Service mitigation program uses participating providers, estimate approval, direct payment, and a workmanship warranty; program workflow applies only when the claim is eligible and the policyholder opts in.",
      contractor:
        "The insured may choose an independent contractor. State Farm’s Select Service program is voluntary and eligibility/location dependent. In that program, estimates flow through the participating provider or network for review; program benefits and direct-payment rules do not automatically apply to non-program work.",
      depreciation:
        "State Farm explains ACV as replacement cost with depreciation deducted and RCV as repair or replacement with like kind and quality, subject to policy terms. Some RCV policies begin with an ACV payment and pay the balance after work is completed or contracted, with time limits. Confirm the actual policy and claim.",
      code:
        "State Farm notes ordinance-or-law coverage may help with required current-code work. Separate upgrades from like-kind repair, cite the adopted code or official requirement, attach permit support, and confirm coverage and limits with the claim handler.",
    },
  },
};

const carrierOrder: CarrierKey[] = [
  "nationwide",
  "aaa",
  "mercury",
  "state-farm",
];

type EstimateOperation = {
  id: string;
  label: string;
  aliases: RegExp;
  support: string[];
};

const estimateOperations: EstimateOperation[] = [
  {
    id: "paint-trim",
    label: "painting baseboards, casing, and trim",
    aliases:
      /(?:\b(?:paint|painting|prime|primer|stain)\b[^?.]{0,100}\b(?:baseboards?|base boards?|casings?|trim|moldings?|mouldings?|door jambs?)\b|\b(?:baseboards?|base boards?|casings?|trim|moldings?|mouldings?|door jambs?)\b[^?.]{0,100}\b(?:paint|painting|prime|primer|stain)\b)/i,
    support: [
      "use a baseboard or trim painting operation measured in linear feet, not a wall-paint square-foot operation",
      "select one-coat or two-coat finish painting from the actual pre-loss finish and repair scope",
      "add primer or sealer only for bare, new, repaired, stained, or otherwise supportable substrate",
      "if the baseboard is damaged and must be replaced, separate removal, replacement material and installation, and finish painting",
      "add cleaning, sanding, filling, caulking, masking, or protection only when necessary and not already included in another operation",
      "document room-by-room linear footage, profile, substrate, finish, coat count, damage, and photos",
    ],
  },
  {
    id: "roofing",
    label: "roofing",
    aliases:
      /\b(?:roof|roofing|shingle|underlayment|felt|ice and water|drip edge|flashing|ridge cap|starter|roof vent|pipe jack)\b/i,
    support: [
      "roof diagram, squares, pitch, eave/rake/ridge/valley lengths, layers, and affected slopes",
      "tear-off and disposal quantities separated from replacement quantities",
      "shingles or roof covering, starter, ridge cap, underlayment, ice/water membrane, drip edge, flashing, vents, and accessories actually required",
      "waste calculation, labor, permits, specifications, warranty, and start/completion dates",
      "overview and close-up photos tying each operation to covered damage",
    ],
  },
  {
    id: "drywall",
    label: "drywall and texture",
    aliases:
      /\b(?:drywall|sheetrock|gypsum|wallboard|texture|skim coat|level\s*[1-5]|tape and mud)\b/i,
    support: [
      "room and wall-versus-ceiling location, measured square footage, and damaged cut line",
      "board thickness and type, including 1/2-inch, 5/8-inch, moisture-resistant, or fire-rated material",
      "remove, dispose, replace, tape/finish, texture, and paint operations identified without duplicating work included in another line",
      "finish level, texture type, number of layers, height or access condition, and code/fire-rating support when applicable",
      "wide-angle and close-up photos, moisture readings or testing, and measurements",
    ],
  },
  {
    id: "paint",
    label: "paint, primer, and surface preparation",
    aliases:
      /\b(?:paint|painting|primer|prime|seal|stain|masking|mask off|surface protection|two coats|coat of paint)\b/i,
    support: [
      "walls, ceilings, trim, doors, and cabinets measured and estimated as separate surfaces",
      "surface square footage or linear footage, substrate, finish, color, and number of coats",
      "why primer, stain blocking, sealing, skim coating, masking, or special preparation is required and not already included",
      "spot repair versus full continuous-surface painting, with color/finish matching evidence when full painting is requested",
      "photos of damage and repaired boundaries plus product or manufacturer requirements when relevant",
    ],
  },
  {
    id: "flooring",
    label: "flooring",
    aliases:
      /\b(?:floor|flooring|carpet|pad|lvp|vinyl plank|hardwood|laminate|tile floor|underlayment|transition strip)\b/i,
    support: [
      "floor plan, affected square footage, continuous areas, material type, quality, and installation method",
      "remove/dispose, substrate preparation, underlayment, material, installation, transitions, and base/quarter-round operations separated as needed",
      "waste calculation based on layout and material rather than an unsupported flat allowance",
      "sample, product identification, matching or availability evidence, and flooring-vendor findings when replacement extent is disputed",
      "photos showing damage, transitions, adjoining continuous areas, and substrate conditions",
    ],
  },
  {
    id: "insulation",
    label: "insulation",
    aliases:
      /\b(?:insulation|batt|blown-in|blown in|r-\d+|fiberglass|cellulose|spray foam)\b/i,
    support: [
      "wall, ceiling, or attic location and measured square footage or volume",
      "existing and required R-value, material type, thickness/depth, and facing",
      "remove/dispose versus replace quantities and why the material cannot be reused",
      "current energy-code or assembly requirement when a different product or R-value is requested",
      "photos, measurements, and manufacturer packaging or coverage data",
    ],
  },
  {
    id: "framing",
    label: "framing and structural work",
    aliases:
      /\b(?:framing|stud|joist|rafter|truss|beam|header|structural|sheathing|subfloor|shoring)\b/i,
    support: [
      "member dimensions, species/grade when known, spacing, count or linear footage, and damaged location",
      "remove, temporary support/shoring, replacement, connectors, blocking, and sheathing operations itemized as applicable",
      "engineer, architect, truss-manufacturer, or building-official direction for structural scope",
      "access, equipment, and trade-sequencing needs that are not included in the base installation operation",
      "overview and close-up photos plus sketches or stamped details when required",
    ],
  },
  {
    id: "trim-doors",
    label: "trim, baseboard, casing, and doors",
    aliases:
      /\b(?:trim|baseboard|base board|casing|door|jamb|molding|moulding|crown|quarter round)\b/i,
    support: [
      "linear footage or count, dimensions, profile, species/material, finish, and affected room",
      "detach/reset versus replacement selected from the actual condition, not assumed",
      "remove/dispose, material, installation, caulking/prep, and paint or stain separated only when not included elsewhere",
      "matching evidence for discontinued or unavailable profiles and practical waste/cut calculation",
      "photos of damage, profile, adjoining runs, and door or jamb components",
    ],
  },
  {
    id: "cabinets-counters",
    label: "cabinets and countertops",
    aliases:
      /\b(?:cabinet|countertop|counter top|vanity|backsplash|toe kick|casework|quartz|granite)\b/i,
    support: [
      "cabinet count or linear footage and countertop square footage with layout",
      "box, face, door/drawer, end panel, toe-kick, hardware, top, backsplash, sink, and appliance impacts identified",
      "detach/reset versus replacement basis and whether plumbing, electrical, templating, or finish work is separate",
      "material, construction grade, profile/color, matching or availability findings, and vendor quote when price-sensitive",
      "overview, interior, damage, and adjoining-component photos",
    ],
  },
  {
    id: "mep",
    label: "plumbing, electrical, and HVAC",
    aliases:
      /\b(?:plumb|electrical|electrician|hvac|mechanical|duct|wire|wiring|outlet|switch|fixture|toilet|sink|faucet|water heater|furnace|heat pump)\b/i,
    support: [
      "device, fixture, run, or equipment count and exact affected location",
      "detach/reset, repair, and replacement operations selected from actual damage and access needs",
      "licensed-trade scope, testing, startup, code, permit, and inspection requirements",
      "access openings and restoration included only when they are necessary and not duplicated",
      "photos, diagnostic findings, trade proposal, and building-official or manufacturer support",
    ],
  },
  {
    id: "contents-protection",
    label: "contents manipulation and protection",
    aliases:
      /\b(?:contents?|move out|pack out|pack back|manipulation|protect(?:ion)?|cover furniture|dust barrier|containment)\b/i,
    support: [
      "room, quantity of contents, move distance, storage need, and labor method",
      "why manipulation, protection, containment, or temporary storage is necessary to perform covered repairs",
      "crew size and hours or measured area, with no duplication of labor included in trade line items",
      "before-work room photos and documentation of special handling or access limits",
      "invoice, storage agreement, or subcontractor bid when the amount is not supported by the estimating database",
    ],
  },
  {
    id: "demo-debris",
    label: "demolition, debris, hauling, and disposal",
    aliases:
      /\b(?:demo|demolition|debris|haul|dump|disposal|landfill|load and haul|tear out|tear-off)\b/i,
    support: [
      "material and measured removal quantity tied to the covered scope",
      "labor, equipment, haul/load size, trips, dump fees, and special handling separated without duplication",
      "hazardous-material testing, abatement, or disposal requirements when applicable",
      "photos before removal and load, weight, landfill, or disposal receipts when available",
      "reason the debris operation is not already included in the selected removal line item",
    ],
  },
  {
    id: "permits-code",
    label: "permits and code upgrades",
    aliases:
      /\b(?:permit|code upgrade|ordinance|law coverage|building code|inspection fee)\b/i,
    support: [
      "adopted code section or written building-official requirement",
      "permit or inspection fee schedule and jurisdiction",
      "like-kind repair separated from the incremental code-required work",
      "quantity and cost for each required upgrade",
      "policy coverage and limit confirmation because code coverage is claim-specific",
    ],
  },
  {
    id: "op-supervision",
    label: "overhead, profit, supervision, and project management",
    aliases:
      /\b(?:o\s*&\s*p|overhead(?: and| &)? profit|general contractor overhead|supervision|project management|coordination|markup)\b/i,
    support: [
      "the trades and complexity requiring coordination, sequencing, scheduling, warranty responsibility, and project administration",
      "specific supervision or project-management tasks not already included in line-item labor",
      "subcontractor bids, job conditions, duration, and scope supporting the requested amount",
      "avoid presenting a trade count or fixed percentage as an automatic carrier rule",
      "obtain the assigned adjuster’s written claim-specific position",
    ],
  },
  {
    id: "labor-minimum",
    label: "labor minimums, service calls, and trip charges",
    aliases:
      /\b(?:labor minimum|minimum labor|service call|trip charge|mobilization|minimum charge)\b/i,
    support: [
      "trade, task, location, and why a qualified contractor must mobilize for a small scope",
      "database labor-minimum report or local vendor invoice/bid",
      "confirmation that the minimum is not already generated elsewhere in the estimate",
      "travel or access condition only when actually incurred and separately supportable",
      "assigned adjuster approval when the carrier estimate does not include the charge",
    ],
  },
  {
    id: "waste",
    label: "material waste",
    aliases:
      /\b(?:waste|waste factor|cut waste|material overage|extra material)\b/i,
    support: [
      "net measured quantity and gross order quantity shown separately",
      "layout, pattern, roll or sheet size, roof geometry, cuts, seams, and manufacturer installation requirements",
      "calculation specific to the material and job rather than an unsupported universal percentage",
      "vendor takeoff or order documentation when available",
      "confirmation that waste is not already included in the estimating line item",
    ],
  },
  {
    id: "matching",
    label: "matching and continuous finishes",
    aliases:
      /\b(?:match|matching|uniform appearance|continuous finish|discontinued|unavailable material|line of sight)\b/i,
    support: [
      "sample, manufacturer identification, age, color, pattern, profile, sheen, and availability findings",
      "photos showing the damaged material and adjoining continuous surfaces or runs",
      "supplier or manufacturer statement and professional matching report when useful",
      "repair boundary and why a reasonable match cannot be achieved",
      "applicable policy language and state law because matching obligations are jurisdiction- and claim-specific",
    ],
  },
  {
    id: "detach-reset",
    label: "detach and reset",
    aliases:
      /\b(?:detach and reset|detach\s*&\s*reset|remove and reset|remove\/reset|d\s*&\s*r)\b/i,
    support: [
      "item, count, location, and why it must be removed to access covered repairs",
      "condition showing the item is reusable rather than damaged and requiring replacement",
      "disconnect/reconnect, protection, storage, testing, or licensed-trade needs",
      "photos before removal and after reset",
      "confirmation that access or reset labor is not already included in another operation",
    ],
  },
  {
    id: "tax",
    label: "sales tax and material tax",
    aliases:
      /\b(?:sales tax|material tax|taxable|tax rate)\b/i,
    support: [
      "loss-location tax jurisdiction and applicable rate",
      "taxable material or service base separated from non-taxable labor when required",
      "estimating-platform tax settings and vendor invoices",
      "avoid applying tax twice when it is already included in a quote or unit price",
      "claim-specific confirmation for unusual or disputed tax treatment",
    ],
  },
  {
    id: "cleaning",
    label: "construction and final cleaning",
    aliases:
      /\b(?:final clean|construction clean|cleaning|post construction|HEPA vacuum|clean surfaces)\b/i,
    support: [
      "rooms or measured area, surfaces, contamination, and cleaning method",
      "why cleaning is required by the covered repair work and not included in another operation",
      "crew size, hours, equipment, and specialty method when applicable",
      "before/after photos and protocol or invoice for specialty cleaning",
      "separate routine contractor cleanup from additional covered specialty cleaning",
    ],
  },
];

function carrierKeys(question: string) {
  const value = question.toLowerCase();
  if (
    /\b(all (?:four|4)|all carriers|compare (?:the )?(?:four|4)|each carrier)\b/.test(
      value,
    )
  )
    return carrierOrder;
  const keys: CarrierKey[] = [];
  if (/\bnationwide\b/.test(value)) keys.push("nationwide");
  if (
    /\b(?:aaa|csaa|auto club(?: enterprises)?|automobile club)\b/.test(value)
  )
    keys.push("aaa");
  if (/\bmercury(?: insurance)?\b/.test(value)) keys.push("mercury");
  if (/\bstate\s*farm\b/.test(value)) keys.push("state-farm");
  return keys;
}

function operationFromQuestion(question: string) {
  return estimateOperations.find((operation) => operation.aliases.test(question));
}

function publishedOperationGuidance(
  carrier: CarrierKey,
  operation: EstimateOperation,
) {
  if (carrier === "state-farm" && operation.id === "roofing")
    return "Confirmed public detail: State Farm says a roof-repair estimate should include material quantities for all needed roofing materials—including vents, flashing, and other damaged roofing items—plus labor charges, work specifications, approximate start/completion dates, payment procedures, permits when applicable, and warranty details.";
  if (carrier === "state-farm")
    return "State Farm publicly requires a detailed written estimate with material quantities, labor charges, work specifications, dates, payment procedures, and permits where applicable, but the reviewed public property pages do not publish an automatic approval rule or Xactimate code for this specific operation.";
  if (carrier === "aaa")
    return "AAA publicly says the contractor should bid the same covered repair scope, and that the contractor and claims representative should resolve covered estimate differences before additional costs or repairs. The reviewed public AAA property material does not publish an automatic approval rule or Xactimate code for this specific operation.";
  if (carrier === "mercury")
    return "Mercury publicly says claim-amount disputes may be supported with an independent repair estimate, damage photos, and receipts. The reviewed public Mercury property material does not publish an automatic approval rule or Xactimate code for this specific operation.";
  return "Nationwide publicly directs customers to document damage and upload supporting photos and documents through the property claim. I could not verify a public carrier-wide automatic approval rule or Xactimate code for this specific operation; confirm the claim-specific position in writing with the assigned adjuster.";
}

function lineItemAnswer(carrier: CarrierKey, operation: EstimateOperation) {
  const profile = profiles[carrier];
  const direct =
    operation.id === "paint-trim"
      ? `Direct estimating answer: Use a baseboard/trim painting operation measured in linear feet. Choose one-coat or two-coat painting based on the actual scope. Add primer/sealer only where the substrate requires it. If the baseboard is being replaced, estimate removal, replacement material/installation, and painting as separate operations. Add prep or masking only when it is necessary and not already included. ${profile.name} does not publish a universal required Xactimate line code, so verify the exact code and inclusions in the active price list rather than relying on a memorized code.`
      : "";
  return `${profile.name} — ${operation.label}
${direct ? `${direct}\n\n` : ""}Published carrier guidance: ${publishedOperationGuidance(carrier, operation)}

Estimator support checklist:
${operation.support.map((item) => `• ${item}`).join("\n")}

Supplement handling: ${profile.guidance.supplement}

Status: This is an operation-specific estimating and documentation guide, not a promise of coverage or payment. The issued policy, cause of loss, state law, estimating-platform inclusions, written program instructions, and assigned adjuster control.`;
}

function topicFromQuestion(question: string): Topic {
  if (
    /\b(?:o\s*&\s*p|overhead(?: and| &)? profit|labor minimum|minimum labor|price list|xactimate|symbility|matching|match|waste factor|sales tax|tax|markup)\b/i.test(
      question,
    )
  )
    return "unpublished";
  if (
    /\b(?:supplement|additional damage|hidden damage|missed damage|omitted|scope difference|estimate difference)\b/i.test(
      question,
    )
  )
    return "supplement";
  if (
    /\b(?:photo|video|document|documentation|receipt|invoice|proof|evidence|inspection)\b/i.test(
      question,
    )
  )
    return "documentation";
  if (
    /\b(?:depreciation|actual cash value|acv|replacement cost|rcv|holdback)\b/i.test(
      question,
    )
  )
    return "depreciation";
  if (
    /\b(?:code|ordinance|permit|upgrade|building official)\b/i.test(question)
  )
    return "code";
  if (
    /\b(?:mitigation|emergency|temporary repair|dry out|drying|tarp|prevent further)\b/i.test(
      question,
    )
  )
    return "mitigation";
  if (
    /\b(?:contractor|preferred vendor|network|select service|contractor connection|repair program)\b/i.test(
      question,
    )
  )
    return "contractor";
  if (
    /\b(?:estimate|estimating|scope|line items?|roof estimate|repair estimate)\b/i.test(
      question,
    )
  )
    return "estimate";
  return "overview";
}

function asksForReferences(question: string) {
  return /\b(?:source|sources|citation|citations|reference|references|link|links|where did (?:you|that) (?:get|come from)|show me the (?:rule|guideline|source))\b/i.test(
    question,
  );
}

function unpublishedAnswer(carrier: CarrierProfile) {
  return `${carrier.name}: I could not verify a public carrier-wide property-estimating rule for that item. Do not treat a customary practice as an automatic allowance. Ask the assigned adjuster to confirm the claim-specific position in writing, and support the request with the affected scope, quantities, trade coordination, local pricing, policy or code basis when relevant, and invoices or bids.`;
}

export function carrierGuidelineAnswer(
  question: string,
): CarrierGuidelineResult | null {
  const keys = carrierKeys(question);
  if (!keys.length) return null;
  if (
    !/\b(?:guideline|require|rule|allow|approve|estimate|estimating|scope|line items?|supplement|additional damage|hidden damage|documentation|photo|video|receipt|invoice|depreciation|actual cash value|acv|replacement cost|rcv|holdback|code|ordinance|permit|upgrade|mitigation|emergency|temporary repair|contractor|preferred vendor|network|repair program|o\s*&\s*p|overhead|profit|labor minimum|price list|xactimate|symbility|matching|waste factor|sales tax|markup)\b/i.test(
      question,
    )
  )
    return null;
  const topic = topicFromQuestion(question);
  const operation = operationFromQuestion(question);
  const fullGuide =
    /\b(?:all|full|complete|comprehensive|every)\b[^?.]{0,40}\b(?:guideline|requirement|rule)s?\b/i.test(
      question,
    );
  const answerParts = keys.map((key) => {
    const profile = profiles[key];
    const guidance = operation
      ? lineItemAnswer(key, operation).replace(`${profile.name} — ${operation.label}\n`, "")
      : fullGuide
      ? [
          ["Estimate", profile.guidance.estimate],
          ["Documentation", profile.guidance.documentation],
          ["Supplements", profile.guidance.supplement],
          ["Mitigation", profile.guidance.mitigation],
          ["Contractor or repair program", profile.guidance.contractor],
          ["Depreciation", profile.guidance.depreciation],
          ["Code upgrades", profile.guidance.code],
          [
            "Items without a public universal rule",
            unpublishedAnswer(profile).replace(`${profile.name}: `, ""),
          ],
          [
            "Line-item reference available",
            estimateOperations.map((operation) => operation.label).join("; "),
          ],
        ]
          .map(([label, detail]) => `${label}: ${detail}`)
          .join("\n")
      : topic === "unpublished"
        ? unpublishedAnswer(profile)
        : profile.guidance[topic];
    return `${profile.name}\n${guidance}\nApplicability: ${profile.scope}`;
  });
  const references = asksForReferences(question)
    ? keys.flatMap((key) => profiles[key].references)
    : [];
  const heading =
    keys.length > 1
      ? `Carrier comparison — ${operation ? operation.label : fullGuide ? "complete public-guidance summary" : topic === "unpublished" ? "claim-specific estimating item" : topic}`
      : operation
        ? `${profiles[keys[0]].name} — ${operation.label}`
        : `${profiles[keys[0]].name} estimating guidance`;
  return {
    answer: `${heading}\n\n${answerParts.join("\n\n")}\n\nResearch checked ${CARRIER_GUIDELINES_CHECKED_ON}. Public guidance is a starting point; the issued policy, state law, written assignment/program instructions, and assigned adjuster control the individual claim.`,
    references,
    liveLookupRecommended:
      Boolean(operation) ||
      topic === "unpublished" ||
      /\b(?:search|look up|online|internet|current|latest|verify)\b/i.test(
        question,
      ),
  };
}

export function carrierOfficialReferences(question: string) {
  return carrierKeys(question).flatMap((key) => profiles[key].references);
}

export function isCarrierGuidelineQuestion(question: string) {
  return Boolean(carrierGuidelineAnswer(question));
}

export const __carrierGuidelinesTest = {
  asksForReferences,
  carrierGuidelineAnswer,
  carrierOfficialReferences,
  operationFromQuestion,
  topicFromQuestion,
};
