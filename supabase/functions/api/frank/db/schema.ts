import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "./pg-compat.ts";

export const users = sqliteTable("users", {
  email: text("email").primaryKey(),
  displayName: text("display_name").notNull(),
  role: text("role").notNull().default("Field Crew"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const revokedUsers = sqliteTable("revoked_users", {
  email: text("email").primaryKey(),
  displayName: text("display_name").notNull().default(""),
  revokedBy: text("revoked_by").notNull().default(""),
  revokedAt: text("revoked_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const userInvitations = sqliteTable("user_invitations", {
  email: text("email").primaryKey().references(() => users.email, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  invitationCode: text("invitation_code").notNull(),
  expiresAt: text("expires_at").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  usedAt: text("used_at").notNull().default(""),
}, table => [
  uniqueIndex("user_invitations_token_idx").on(table.tokenHash),
]);

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  jobNumber: text("job_number").notNull().default(""),
  claimNumber: text("claim_number").notNull().default(""),
  carrier: text("carrier").notNull().default(""),
  name: text("name").notNull(),
  address: text("address").notNull(),
  lossType: text("loss_type").notNull(),
  status: text("status").notNull().default("Pre-construction"),
  replacementCost: real("replacement_cost").notNull(),
  actualCashValue: real("actual_cash_value").notNull(),
  measurements: text("measurements").notNull().default("{}"),
  superintendentId: text("superintendent_id").notNull().default(""),
  projectManagers: text("project_managers").notNull().default("[]"),
  currentJobId: text("current_job_id").notNull().default(""),
  targetStart: text("target_start").notNull(),
  importedAt: text("imported_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const scheduleCrews = sqliteTable("schedule_crews", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  trade: text("trade").notNull().default("Field crew"),
  sortOrder: integer("sort_order").notNull().default(0),
});

export const scheduleAssignments = sqliteTable("schedule_assignments", {
  id: text("id").primaryKey(),
  jobNumber: text("job_number").notNull(),
  customer: text("customer").notNull().default(""),
  trade: text("trade").notNull().default("OTHER"),
  crewId: text("crew_id").references(() => scheduleCrews.id, { onDelete: "set null" }),
  startDate: text("start_date"),
  duration: integer("duration").notNull().default(1),
  scheduler: text("scheduler").notNull().default("Unassigned"),
  color: text("color").notNull().default("OTHER"),
  notes: text("notes").notNull().default(""),
}, table => [
  index("schedule_assignments_date_idx").on(table.startDate, table.crewId),
  index("schedule_assignments_job_idx").on(table.jobNumber),
]);

export const scheduleJobs = sqliteTable("schedule_jobs", {
  id: text("id").primaryKey(),
  jobNumber: text("job_number").notNull(),
  customerName: text("customer_name").notNull().default(""),
  address: text("address").notNull().default(""),
}, table => [
  uniqueIndex("schedule_jobs_number_idx").on(table.jobNumber),
]);

export const scheduleMeta = sqliteTable("schedule_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
});

export const projectMembers = sqliteTable("project_members", {
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  email: text("email").notNull().references(() => users.email, { onDelete: "cascade" }),
  accessLevel: text("access_level").notNull().default("Field"),
  assignedAt: text("assigned_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  uniqueIndex("project_members_project_email_idx").on(table.projectId, table.email),
  index("project_members_email_idx").on(table.email),
]);

export const tasks = sqliteTable("tasks", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  sourceDocumentId: text("source_document_id").notNull().default(""),
  sourceType: text("source_type").notNull().default("Estimate"),
  sourceLineItem: integer("source_line_item").notNull(),
  room: text("room").notNull(),
  trade: text("trade").notNull(),
  description: text("description").notNull(),
  quantity: real("quantity"),
  unit: text("unit").notNull().default(""),
  unitPrice: real("unit_price").notNull().default(0),
  tax: real("tax").notNull().default(0),
  overheadProfit: real("overhead_profit").notNull().default(0),
  budget: real("budget").notNull(),
  depreciation: real("depreciation").notNull().default(0),
  actualCashValue: real("actual_cash_value").notNull().default(0),
  status: text("status").notNull().default("Not Started"),
  priority: text("priority").notNull().default("Normal"),
  assignedTo: text("assigned_to").notNull().default(""),
  plannedStart: text("planned_start").notNull(),
  plannedFinish: text("planned_finish").notNull(),
  updatedBy: text("updated_by").notNull().default(""),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
});

export const documents = sqliteTable("documents", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id),
  category: text("category").notNull(),
  title: text("title").notNull(),
  fileName: text("file_name").notNull(),
  storageKey: text("storage_key").notNull(),
  contentType: text("content_type").notNull().default("application/octet-stream"),
  size: integer("size").notNull().default(0),
  uploadedBy: text("uploaded_by").notNull(),
  uploadedAt: text("uploaded_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  index("documents_project_idx").on(table.projectId),
]);

export const scopeImports = sqliteTable("scope_imports", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  documentId: text("document_id").notNull().references(() => documents.id, { onDelete: "cascade" }),
  importType: text("import_type").notNull(),
  replacementCost: real("replacement_cost").notNull().default(0),
  actualCashValue: real("actual_cash_value").notNull().default(0),
  itemCount: integer("item_count").notNull().default(0),
  importedBy: text("imported_by").notNull(),
  importedAt: text("imported_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  uniqueIndex("scope_imports_document_idx").on(table.documentId),
  index("scope_imports_project_idx").on(table.projectId, table.importType),
]);

export const projectCosts = sqliteTable("project_costs", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  costType: text("cost_type").notNull(),
  trade: text("trade").notNull().default(""),
  vendor: text("vendor").notNull().default(""),
  description: text("description").notNull(),
  amount: real("amount").notNull(),
  costDate: text("cost_date").notNull(),
  status: text("status").notNull().default("Committed"),
  contractApplied: integer("contract_applied", { mode: "boolean" }).notNull().default(false),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  index("project_costs_project_idx").on(table.projectId, table.costDate),
  index("project_costs_type_idx").on(table.projectId, table.costType),
]);

export const projectBilling = sqliteTable("project_billing", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  entryType: text("entry_type").notNull().default("Billing"),
  reference: text("reference").notNull().default(""),
  description: text("description").notNull(),
  billedAmount: real("billed_amount").notNull().default(0),
  paidAmount: real("paid_amount").notNull().default(0),
  issueDate: text("issue_date").notNull(),
  dueDate: text("due_date").notNull().default(""),
  paidDate: text("paid_date").notNull().default(""),
  documentId: text("document_id").notNull().default(""),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  index("project_billing_project_idx").on(table.projectId, table.issueDate),
]);

export const projectPortals = sqliteTable("project_portals", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  portalType: text("portal_type").notNull(),
  recipientName: text("recipient_name").notNull().default(""),
  recipientEmail: text("recipient_email").notNull().default(""),
  tokenHash: text("token_hash").notNull(),
  permissionsJson: text("permissions_json").notNull().default("{}"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  expiresAt: text("expires_at").notNull().default(""),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  lastAccessedAt: text("last_accessed_at").notNull().default(""),
}, table => [
  uniqueIndex("project_portals_project_type_idx").on(table.projectId, table.portalType),
  uniqueIndex("project_portals_token_idx").on(table.tokenHash),
]);

export const portalNotes = sqliteTable("portal_notes", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  channel: text("channel").notNull(),
  authorType: text("author_type").notNull(),
  authorName: text("author_name").notNull(),
  body: text("body").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  index("portal_notes_project_channel_idx").on(table.projectId, table.channel, table.createdAt),
]);

export const currentJobs = sqliteTable("current_jobs", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().default(""),
  projectManagers: text("project_managers").notNull().default("[]"),
  superintendentId: text("superintendent_id").notNull().default(""),
  clientName: text("client_name").notNull(),
  valuation: real("valuation").notNull().default(0),
  progress: real("progress").notNull().default(0),
  jobUpdate: text("job_update").notNull().default(""),
  lod: text("lod").notNull().default(""),
  supplementNeeded: text("supplement_needed").notNull().default(""),
  changeOrder: text("change_order").notNull().default(""),
  paymentType: text("payment_type").notNull().default(""),
  location: text("location").notNull().default(""),
  priority: text("priority").notNull().default(""),
  sourceKey: text("source_key").notNull().default(""),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  uniqueIndex("current_jobs_source_idx").on(table.sourceKey),
  index("current_jobs_superintendent_idx").on(table.superintendentId),
]);

export const arRecords = sqliteTable("ar_records", {
  id: text("id").primaryKey(),
  sourceKey: text("source_key").notNull().default(""),
  customer: text("customer").notNull().default(""),
  invoiceNumber: text("invoice_number").notNull().default(""),
  project: text("project").notNull().default(""),
  projectManagerId: text("project_manager_id").notNull().default(""),
  invoiceDate: text("invoice_date").notNull().default(""),
  dueDate: text("due_date").notNull().default(""),
  originalAmount: real("original_amount").notNull().default(0),
  balance: real("balance").notNull().default(0),
  paidAmount: real("paid_amount").notNull().default(0),
  status: text("status").notNull().default(""),
  agingBucket: text("aging_bucket").notNull().default(""),
  dataJson: text("data_json").notNull().default("{}"),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
  updatedAt: text("updated_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  uniqueIndex("ar_records_source_idx").on(table.sourceKey),
  index("ar_records_due_idx").on(table.dueDate),
]);

export const designConcepts = sqliteTable("design_concepts", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().default(""),
  title: text("title").notNull(),
  prompt: text("prompt").notNull(),
  roomType: text("room_type").notNull().default("Room"),
  style: text("style").notNull().default(""),
  quality: text("quality").notNull().default("medium"),
  sourceStorageKey: text("source_storage_key").notNull(),
  sourceFileName: text("source_file_name").notNull(),
  resultStorageKey: text("result_storage_key").notNull(),
  referenceKeysJson: text("reference_keys_json").notNull().default("[]"),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  index("design_concepts_project_idx").on(table.projectId, table.createdAt),
  index("design_concepts_creator_idx").on(table.createdBy, table.createdAt),
]);

export const designUploads = sqliteTable("design_uploads", {
  id: text("id").primaryKey(),
  storageKey: text("storage_key").notNull(),
  fileName: text("file_name").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  createdBy: text("created_by").notNull(),
  createdAt: text("created_at").notNull().default(sql`CURRENT_TIMESTAMP`),
}, table => [
  index("design_uploads_creator_idx").on(table.createdBy, table.createdAt),
]);
