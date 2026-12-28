import { getD1 } from "../db/index.ts";

let portalTablesReady: Promise<void> | null = null;

export async function ensurePortalTables() {
  if (portalTablesReady) return portalTablesReady;
  portalTablesReady = (async () => {
    const d1 = await getD1();
    await d1.batch([
      d1.prepare(`CREATE TABLE IF NOT EXISTS project_portals (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL,
        portal_type TEXT NOT NULL,
        recipient_name TEXT NOT NULL DEFAULT '',
        recipient_email TEXT NOT NULL DEFAULT '',
        token_hash TEXT NOT NULL,
        permissions_json TEXT NOT NULL DEFAULT '{}',
        active INTEGER NOT NULL DEFAULT 1,
        expires_at TEXT NOT NULL DEFAULT '',
        created_by TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        last_accessed_at TEXT NOT NULL DEFAULT '',
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`),
      d1.prepare("CREATE UNIQUE INDEX IF NOT EXISTS project_portals_project_type_idx ON project_portals(project_id, portal_type)"),
      d1.prepare("CREATE UNIQUE INDEX IF NOT EXISTS project_portals_token_idx ON project_portals(token_hash)"),
      d1.prepare(`CREATE TABLE IF NOT EXISTS portal_notes (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL,
        channel TEXT NOT NULL,
        author_type TEXT NOT NULL,
        author_name TEXT NOT NULL,
        body TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`),
      d1.prepare("CREATE INDEX IF NOT EXISTS portal_notes_project_channel_idx ON portal_notes(project_id, channel, created_at)"),
    ]);
  })().catch(error => {
    portalTablesReady = null;
    throw error;
  });
  return portalTablesReady;
}

export async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

export function createPortalToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

