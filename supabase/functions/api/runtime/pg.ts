// One Postgres connection pool for the function, tuned so values come back
// in the same shapes Frank's Cloudflare D1 code expects:
//   numeric/bigint -> number, date -> "YYYY-MM-DD", timestamptz -> "YYYY-MM-DD HH:MM:SS" (UTC),
//   json/jsonb -> the raw JSON text, NULL date/timestamp -> "".
import postgres from "postgres";

const DATE_OIDS = new Set([1082, 1114, 1184]);

let client: postgres.Sql | null = null;
let drizzleClient: postgres.Sql | null = null;

// Raw SQL (Frank's d1.prepare calls) uses pg(). Drizzle gets its own pool,
// because drizzle rewrites the date parsers on the client it is handed.
export function pg(): postgres.Sql {
  client ??= createClient();
  return client;
}

export function pgForDrizzle(): postgres.Sql {
  drizzleClient ??= createClient();
  return drizzleClient;
}

function createClient(): postgres.Sql {
  const url = Deno.env.get("SUPABASE_DB_URL") ?? Deno.env.get("RPM_DB_URL");
  if (!url) throw new Error("SUPABASE_DB_URL is not set");
  return postgres(url, {
    max: 2,
    prepare: false, // Supabase's transaction pooler doesn't support prepared statements
    onnotice: () => {},
    connection: { TimeZone: "UTC", application_name: "rpm-api" },
    types: {
      rpmNumber: { to: 1700, from: [1700, 20], serialize: (x: unknown) => String(x), parse: (x: string) => Number(x) },
      rpmDate: { to: 1082, from: [1082], serialize: (x: unknown) => String(x), parse: (x: string) => x },
      rpmTimestamp: { to: 1184, from: [1184, 1114], serialize: (x: unknown) => String(x), parse: (x: string) => x.slice(0, 19) },
      rpmJson: {
        to: 3802, from: [3802, 114],
        serialize: (x: unknown) => (typeof x === "string" ? x : JSON.stringify(x)),
        parse: (x: string) => x,
      },
    },
    transform: {
      value: {
        from: (value: unknown, column: { type: number }) =>
          value === null && DATE_OIDS.has(column.type) ? "" : value,
      },
    },
  });
}

// Parameter types per SQL text, so "" can be sent as NULL into date columns
// (SQLite stored blank dates as ''; Postgres needs NULL).
const paramTypeCache = new Map<string, number[]>();

export async function normalizeParams(sql: postgres.Sql | postgres.TransactionSql, text: string, params: unknown[]) {
  if (!params.some(p => p === "" || typeof p === "boolean")) return params;
  let types = paramTypeCache.get(text);
  if (!types) {
    const described = await sql.unsafe(text, params.map(p => (p === "" ? null : p)) as never[]).describe();
    types = described.types as number[];
    paramTypeCache.set(text, types);
  }
  return params.map((p, i) => (p === "" && DATE_OIDS.has(types![i]) ? null : p));
}
