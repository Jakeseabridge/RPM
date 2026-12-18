// A drop-in stand-in for Cloudflare D1 (`env.DB`) backed by Supabase Postgres.
// Frank's routes call d1.prepare(sql).bind(...).all() / .first() / .run() and
// d1.batch([...]); this keeps that API and translates SQLite SQL to Postgres.
import type postgres from "postgres";
import { normalizeParams, pg } from "./pg.ts";

type Exec = postgres.Sql | postgres.TransactionSql;

// Lazy "CREATE TABLE IF NOT EXISTS" / PRAGMA / ALTER calls in Frank's routes:
// the Supabase migrations already created everything, so these do nothing.
const SCHEMA_ONLY = /^\s*(CREATE\s+(TABLE|UNIQUE\s+INDEX|INDEX)|ALTER\s+TABLE|PRAGMA|DROP\s+INDEX)/i;

// Conflict targets for SQLite's INSERT OR REPLACE.
const REPLACE_KEYS: Record<string, string[]> = {
  schedule_meta: ["key"],
  ar_import_meta: ["id"],
  schedule_jobs: ["job_number"],
};

const BOOLEAN_COLUMNS = ["active", "contract_applied", "safety_clear"];

const cache = new Map<string, string>();

export function translateSql(input: string): string {
  const hit = cache.get(input);
  if (hit) return hit;
  let sql = input;

  // ? placeholders -> $1, $2 ... (outside quoted literals)
  let n = 0;
  let out = "";
  let quote: string | null = null;
  for (const ch of sql) {
    if (quote) {
      out += ch;
      if (ch === quote) quote = null;
    } else if (ch === "'" || ch === '"') {
      quote = ch;
      out += ch;
    } else if (ch === "?") {
      out += `$${++n}`;
    } else out += ch;
  }
  sql = out;

  // camelCase aliases must be quoted or Postgres folds them to lower case
  const aliases = new Set<string>();
  sql = sql.replace(/\bAS\s+([a-z]+[A-Z][A-Za-z0-9]*)\b/g, (_m, alias) => {
    aliases.add(alias);
    return `AS "${alias}"`;
  });
  // ...and later references to those aliases (ORDER BY plannedStart) too
  for (const alias of aliases) {
    sql = sql.replace(new RegExp(`(?<!["\\w.])${alias}(?![\\w"])`, "g"), `"${alias}"`);
  }

  // SQLite scalar MAX/MIN with 2+ args -> GREATEST/LEAST
  sql = sql.replace(/\bMAX\s*\(\s*0\s*,/gi, "GREATEST(0,");
  sql = sql.replace(/\bMIN\s*\(\s*([^(),]+)\s*,\s*([^(),]+)\)/gi, (m, a, b) =>
    /\s/.test(a.trim()) ? m : `LEAST(${a}, ${b})`);

  // SQLite LIKE is case-insensitive for ASCII
  sql = sql.replace(/\bNOT\s+LIKE\b/gi, "NOT ILIKE").replace(/(?<!NOT\s)\bLIKE\b/gi, "ILIKE");

  // Boolean columns compared with 0/1
  for (const col of BOOLEAN_COLUMNS) {
    sql = sql.replace(new RegExp(`\\b${col}\\s*=\\s*1\\b`, "g"), `${col} = true`);
    sql = sql.replace(new RegExp(`\\b${col}\\s*=\\s*0\\b`, "g"), `${col} = false`);
  }

  // INSERT OR IGNORE -> ON CONFLICT DO NOTHING
  if (/INSERT\s+OR\s+IGNORE\s+INTO/i.test(sql)) {
    sql = sql.replace(/INSERT\s+OR\s+IGNORE\s+INTO/i, "INSERT INTO");
    sql = sql.replace(/;?\s*$/, " ON CONFLICT DO NOTHING");
  }

  // INSERT OR REPLACE -> ON CONFLICT (key) DO UPDATE
  const replace = sql.match(/INSERT\s+OR\s+REPLACE\s+INTO\s+(\w+)\s*\(([^)]+)\)/i);
  if (replace) {
    const [, table, colList] = replace;
    const cols = colList.split(",").map(c => c.trim());
    const keys = REPLACE_KEYS[table] ?? ["id"];
    const updates = cols.filter(c => !keys.includes(c)).map(c => `${c} = EXCLUDED.${c}`);
    sql = sql.replace(/INSERT\s+OR\s+REPLACE\s+INTO/i, "INSERT INTO");
    sql = sql.replace(/;?\s*$/, ` ON CONFLICT (${keys.join(", ")}) DO ${updates.length ? `UPDATE SET ${updates.join(", ")}` : "NOTHING"}`);
  }

  // SQLite datetime helpers occasionally used in defaults / filters
  sql = sql.replace(/datetime\(\s*'now'\s*\)/gi, "CURRENT_TIMESTAMP");

  cache.set(input, sql);
  return sql;
}

type Meta = { changes: number; last_row_id: number; duration: number; rows_read: number; rows_written: number };

class Statement {
  constructor(readonly source: string, readonly params: unknown[] = []) {}

  bind(...values: unknown[]) {
    return new Statement(this.source, values.map(v => (v === undefined ? null : v)));
  }

  async execute(exec: Exec = pg()) {
    if (SCHEMA_ONLY.test(this.source)) return { rows: [] as Record<string, unknown>[], count: 0 };
    if (/sqlite_master/i.test(this.source)) {
      // Frank's code only uses this to ask "does table X exist?"; every table exists here.
      const name = this.params[0];
      return { rows: name ? [{ name }] : [], count: name ? 1 : 0 };
    }
    const text = translateSql(this.source);
    const params = await normalizeParams(exec, text, this.params);
    const result = await exec.unsafe(text, params as never[]);
    return { rows: [...result] as Record<string, unknown>[], count: result.count ?? result.length };
  }

  async all<T = Record<string, unknown>>() {
    const { rows } = await this.execute();
    return { results: rows as T[], success: true, meta: meta(rows.length) };
  }

  async first<T = Record<string, unknown>>(column?: string) {
    const { rows } = await this.execute();
    const row = rows[0];
    if (!row) return null;
    return (column ? row[column] : row) as T;
  }

  async run() {
    const { count } = await this.execute();
    return { success: true, results: [], meta: meta(count) };
  }

  async raw<T = unknown[]>() {
    const { rows } = await this.execute();
    return rows.map(r => Object.values(r)) as T[];
  }
}

function meta(changes: number): Meta {
  return { changes, last_row_id: 0, duration: 0, rows_read: changes, rows_written: changes };
}

export const d1 = {
  prepare(sql: string) {
    return new Statement(sql);
  },
  async batch(statements: Statement[]) {
    // D1 batches are atomic; run them in one transaction.
    const work = statements.filter(s => !SCHEMA_ONLY.test(s.source));
    if (!work.length) return statements.map(() => ({ success: true, results: [], meta: meta(0) }));
    return await pg().begin(async tx => {
      const out = [];
      for (const s of statements) {
        const { rows, count } = await s.execute(tx);
        out.push({ success: true, results: rows, meta: meta(count) });
      }
      return out;
    });
  },
  async exec(sql: string) {
    if (SCHEMA_ONLY.test(sql)) return { count: 0, duration: 0 };
    await pg().unsafe(translateSql(sql));
    return { count: 1, duration: 0 };
  },
};

export type D1Like = typeof d1;
