import { getD1 } from "../../../db/index.ts";
import { isManagerRole } from "../../../lib/access-policy.ts";
import { isPortalType, normalizePortalPermissions, parsePortalPermissions, type PortalType } from "../../../lib/portal-permissions.ts";
import { createPortalToken, ensurePortalTables, sha256 } from "../../../lib/project-portals-server.ts";
import { requireProjectAccess } from "../../../lib/server-auth.ts";

type PortalRow = {
  id: string; projectId: string; portalType: PortalType; recipientName: string; recipientEmail: string;
  permissionsJson: string; active: number; expiresAt: string; createdAt: string; updatedAt: string; lastAccessedAt: string;
};

function outputPortal(row: PortalRow) {
  return { ...row, active: Boolean(row.active), permissions: parsePortalPermissions(row.permissionsJson), permissionsJson: undefined };
}

async function listPortals(projectId: string) {
  const d1 = await getD1();
  const result = await d1.prepare(`SELECT id, project_id AS projectId, portal_type AS portalType,
    recipient_name AS recipientName, recipient_email AS recipientEmail, permissions_json AS permissionsJson,
    active, expires_at AS expiresAt, created_at AS createdAt, updated_at AS updatedAt,
    last_accessed_at AS lastAccessedAt FROM project_portals WHERE project_id = ? ORDER BY portal_type`).bind(projectId).all();
  return ((result.results || []) as unknown as PortalRow[]).map(outputPortal);
}

async function listNotes(projectId: string) {
  const d1 = await getD1();
  const result = await d1.prepare(`SELECT id, project_id AS projectId, channel, author_type AS authorType,
    author_name AS authorName, body, created_at AS createdAt, updated_at AS updatedAt
    FROM portal_notes WHERE project_id = ? ORDER BY created_at ASC`).bind(projectId).all();
  return result.results || [];
}

async function managerAccess(projectId: string) {
  const access = await requireProjectAccess(projectId);
  if (access.error) return access;
  if (!isManagerRole(access.profile.role)) return { error: Response.json({ error: "Project-manager access is required to manage external portals" }, { status: 403 }) };
  return access;
}

export async function GET(request: Request) {
  try {
    await ensurePortalTables();
    const projectId = new URL(request.url).searchParams.get("projectId")?.trim() || "";
    if (!projectId) return Response.json({ error: "Project id is required" }, { status: 400 });
    const access = await managerAccess(projectId); if (access.error) return access.error;
    return Response.json({ portals: await listPortals(projectId), notes: await listNotes(projectId) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to load external portals" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    await ensurePortalTables();
    const body = await request.json() as {
      action?: "generate" | "note"; projectId?: string; portalType?: PortalType; recipientName?: string;
      recipientEmail?: string; permissions?: unknown; note?: string;
    };
    const projectId = body.projectId?.trim() || "";
    if (!projectId || !isPortalType(body.portalType)) return Response.json({ error: "Project and portal type are required" }, { status: 400 });
    const access = await managerAccess(projectId); if (access.error) return access.error;
    const d1 = await getD1();
    if (body.action === "note") {
      const note = body.note?.trim() || "";
      if (!note) return Response.json({ error: "Write an update before posting" }, { status: 400 });
      if (note.length > 5000) return Response.json({ error: "Updates are limited to 5,000 characters" }, { status: 400 });
      const id = crypto.randomUUID();
      await d1.prepare(`INSERT INTO portal_notes (id, project_id, channel, author_type, author_name, body)
        VALUES (?, ?, ?, 'Rhino', ?, ?)`).bind(id, projectId, body.portalType, access.profile.displayName, note).run();
      return Response.json({ notes: await listNotes(projectId) }, { status: 201 });
    }
    const permissions = normalizePortalPermissions(body.permissions);
    const token = createPortalToken(), tokenHash = await sha256(token), id = crypto.randomUUID();
    await d1.prepare(`INSERT INTO project_portals
      (id, project_id, portal_type, recipient_name, recipient_email, token_hash, permissions_json, active, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
      ON CONFLICT(project_id, portal_type) DO UPDATE SET
        recipient_name=excluded.recipient_name, recipient_email=excluded.recipient_email,
        token_hash=excluded.token_hash, permissions_json=excluded.permissions_json,
        active=1, updated_at=CURRENT_TIMESTAMP, created_by=excluded.created_by`)
      .bind(id, projectId, body.portalType, body.recipientName?.trim() || "", body.recipientEmail?.trim().toLowerCase() || "", tokenHash, JSON.stringify(permissions), access.email).run();
    const link = `${new URL(request.url).origin}/portal?token=${encodeURIComponent(token)}`;
    return Response.json({ portal: (await listPortals(projectId)).find(item => item.portalType === body.portalType), link }, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to create external portal" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    await ensurePortalTables();
    const body = await request.json() as { projectId?: string; portalType?: PortalType; recipientName?: string; recipientEmail?: string; permissions?: unknown };
    const projectId = body.projectId?.trim() || "";
    if (!projectId || !isPortalType(body.portalType)) return Response.json({ error: "Project and portal type are required" }, { status: 400 });
    const access = await managerAccess(projectId); if (access.error) return access.error;
    const d1 = await getD1(), permissions = normalizePortalPermissions(body.permissions);
    const result = await d1.prepare(`UPDATE project_portals SET recipient_name=?, recipient_email=?, permissions_json=?, updated_at=CURRENT_TIMESTAMP
      WHERE project_id=? AND portal_type=?`).bind(body.recipientName?.trim() || "", body.recipientEmail?.trim().toLowerCase() || "", JSON.stringify(permissions), projectId, body.portalType).run();
    if (!Number(result.meta.changes)) return Response.json({ error: "Generate this portal link before saving its settings" }, { status: 404 });
    return Response.json({ portal: (await listPortals(projectId)).find(item => item.portalType === body.portalType) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to update portal settings" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    await ensurePortalTables();
    const body = await request.json() as { projectId?: string; portalType?: PortalType };
    const projectId = body.projectId?.trim() || "";
    if (!projectId || !isPortalType(body.portalType)) return Response.json({ error: "Project and portal type are required" }, { status: 400 });
    const access = await managerAccess(projectId); if (access.error) return access.error;
    const d1 = await getD1();
    await d1.prepare("UPDATE project_portals SET active=0, updated_at=CURRENT_TIMESTAMP WHERE project_id=? AND portal_type=?").bind(projectId, body.portalType).run();
    return Response.json({ revoked: body.portalType });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to revoke portal" }, { status: 500 });
  }
}
