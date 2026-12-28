// Lets Frank's SQLite drizzle schema (db/schema.ts) run unchanged on Postgres.
// Each column name maps to its real Postgres type, and values keep the shapes
// Frank's code expects (numbers for money, "" for blank dates, JSON as text).
import { customType, pgTable, index as pgIndex, uniqueIndex as pgUniqueIndex, text as pgText, integer as pgInteger, boolean as pgBoolean } from "drizzle-orm/pg-core";

const DATE_COLUMNS = new Set(["target_start", "planned_start", "planned_finish", "target_date", "cost_date", "issue_date", "due_date", "paid_date", "invoice_date", "report_date", "start_date"]);
const TIMESTAMP_COLUMNS = new Set(["created_at", "updated_at", "imported_at", "assigned_at", "uploaded_at", "submitted_at", "revoked_at", "expires_at", "used_at", "last_accessed_at"]);
const JSON_COLUMNS = new Set(["measurements", "project_managers", "permissions_json", "data_json", "columns_json", "reference_keys_json"]);
const BIGINT_COLUMNS = new Set(["size"]);

const blankToNull = (value: string) => (value === "" ? null : value) as unknown as string;
const nullToBlank = (value: unknown) => (value === null || value === undefined ? "" : String(value));

const dateType = customType<{ data: string; driverData: string }>({
  dataType: () => "date",
  toDriver: blankToNull,
  fromDriver: nullToBlank,
});
const timestampType = customType<{ data: string; driverData: string }>({
  dataType: () => "timestamptz",
  toDriver: blankToNull,
  fromDriver: value => nullToBlank(value).slice(0, 19),
});
const jsonText = customType<{ data: string; driverData: string }>({
  dataType: () => "jsonb",
  toDriver: value => value,
  fromDriver: value => (typeof value === "string" ? value : JSON.stringify(value)),
});
const numericNumber = customType<{ data: number; driverData: string | number }>({
  dataType: () => "numeric",
  toDriver: value => value as unknown as string,
  fromDriver: value => Number(value),
});
const bigintNumber = customType<{ data: number; driverData: string | number }>({
  dataType: () => "bigint",
  toDriver: value => value as unknown as string,
  fromDriver: value => Number(value),
});

export const sqliteTable = pgTable;
export const index = pgIndex;
export const uniqueIndex = pgUniqueIndex;

export function text(name: string, _opts?: unknown) {
  if (DATE_COLUMNS.has(name)) return dateType(name);
  if (TIMESTAMP_COLUMNS.has(name)) return timestampType(name);
  if (JSON_COLUMNS.has(name)) return jsonText(name);
  return pgText(name);
}

export function integer(name: string, opts?: { mode?: string }) {
  if (opts?.mode === "boolean") return pgBoolean(name);
  if (BIGINT_COLUMNS.has(name)) return bigintNumber(name);
  return pgInteger(name);
}

export function real(name: string) {
  return numericNumber(name);
}
