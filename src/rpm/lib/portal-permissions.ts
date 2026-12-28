export const PORTAL_TYPES = ["Adjuster", "Customer"] as const;
export type PortalType = (typeof PORTAL_TYPES)[number];

export const PORTAL_PERMISSION_DEFINITIONS = [
  { key: "overview", label: "Project overview", description: "Job name, job number, address, status, and target start." },
  { key: "claim_details", label: "Claim details", description: "Claim number, insurance carrier, and loss type." },
  { key: "team_contacts", label: "Rhino team", description: "Assigned project manager and superintendent." },
  { key: "milestones", label: "Milestones", description: "Milestone names, dates, and progress." },
  { key: "scope_summary", label: "Scope summary", description: "Trade totals and overall scope value." },
  { key: "scope_details", label: "Detailed scope", description: "Individual estimate and change-order line items." },
  { key: "schedule", label: "Full schedule", description: "Every scheduled trade, date, assignee, and status." },
  { key: "lookahead", label: "3-week look ahead", description: "Work scheduled in the next three-week window." },
  { key: "financial_summary", label: "Financial summary", description: "Contract value, billed, paid, and outstanding amounts." },
  { key: "materials", label: "Material list", description: "Project material quantities and purchase units." },
  { key: "daily_reports", label: "Daily reports", description: "Submitted field reports and report details." },
  { key: "photos", label: "Project photos", description: "Photos from Documents and Daily Reports." },
  { key: "documents_general", label: "General documents", description: "Contracts, receipts, bids, and other shared documents." },
  { key: "estimates", label: "Estimates", description: "Base-estimate documents." },
  { key: "change_orders", label: "Change orders", description: "Change-order documents and scope." },
  { key: "statements_of_work", label: "Statements of Work", description: "Signed SOW documents." },
  { key: "billing_documents", label: "Billing documents", description: "Billings and payment-order documents." },
  { key: "project_notes", label: "Project Notes and Updates", description: "Private conversation between Rhino and this portal recipient." },
] as const;

export type PortalPermission = (typeof PORTAL_PERMISSION_DEFINITIONS)[number]["key"];
export type PortalPermissions = Record<PortalPermission, boolean>;

const permissionKeys = new Set<string>(PORTAL_PERMISSION_DEFINITIONS.map(item => item.key));

export function defaultPortalPermissions(): PortalPermissions {
  return Object.fromEntries(PORTAL_PERMISSION_DEFINITIONS.map(item => [item.key, item.key === "overview" || item.key === "project_notes"])) as PortalPermissions;
}

export function normalizePortalPermissions(value: unknown): PortalPermissions {
  const defaults = defaultPortalPermissions();
  if (!value || typeof value !== "object" || Array.isArray(value)) return defaults;
  for (const [key, enabled] of Object.entries(value)) {
    if (permissionKeys.has(key)) defaults[key as PortalPermission] = enabled === true;
  }
  return defaults;
}

export function parsePortalPermissions(value: string | null | undefined): PortalPermissions {
  try {
    return normalizePortalPermissions(JSON.parse(value || "{}"));
  } catch {
    return defaultPortalPermissions();
  }
}

export function isPortalType(value: unknown): value is PortalType {
  return value === "Adjuster" || value === "Customer";
}

export function documentPermission(category: string): PortalPermission | null {
  if (category === "Photo") return "photos";
  if (category === "Estimate") return "estimates";
  if (category === "Change Order") return "change_orders";
  if (category === "Statement of Work (SOW)") return "statements_of_work";
  if (category === "Billing" || category === "Payment Order" || category === "Purchase Order") return "billing_documents";
  return "documents_general";
}
