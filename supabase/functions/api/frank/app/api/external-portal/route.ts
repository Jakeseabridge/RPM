import { getD1, getR2 } from "../../../db/index.ts";
import { buildMaterialTakeoff, type MaterialTask } from "../../../lib/materials.ts";
import { documentPermission, parsePortalPermissions, type PortalPermission, type PortalType } from "../../../lib/portal-permissions.ts";
import { ensurePortalTables, sha256 } from "../../../lib/project-portals-server.ts";
import { projectManagerNames } from "../../../lib/project-managers.ts";
import { superintendentName } from "../../../lib/superintendents.ts";

type PortalRow = {
  id: string; projectId: string; portalType: PortalType; recipientName: string; recipientEmail: string;
  permissionsJson: string; active: number; expiresAt: string;
};

async function resolvePortal(token: string) {
  if (!token || token.length < 32) return null;
  await ensurePortalTables();
  const d1 = await getD1(), tokenHash = await sha256(token);
  const portal = await d1.prepare(`SELECT id, project_id AS projectId, portal_type AS portalType,
    recipient_name AS recipientName, recipient_email AS recipientEmail, permissions_json AS permissionsJson,
    active, expires_at AS expiresAt FROM project_portals WHERE token_hash=?`).bind(tokenHash).first<PortalRow>();
  if (!portal || !portal.active || (portal.expiresAt && portal.expiresAt < new Date().toISOString())) return null;
  return { ...portal, permissions: parsePortalPermissions(portal.permissionsJson) };
}

function safeFileName(value: string) {
  return value.replace(/[\r\n"]/g, "").replace(/[^a-zA-Z0-9._() -]/g, "_").slice(0, 180) || "project-file";
}

function allowed(permission: Record<string, boolean>, key: PortalPermission) {
  return permission[key] === true;
}

function addDays(date: Date, days: number) {
  const copy = new Date(date); copy.setUTCDate(copy.getUTCDate() + days); return copy.toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url), token = url.searchParams.get("token") || "", portal = await resolvePortal(token);
    if (!portal) return Response.json({ error: "This portal link is invalid or has been revoked" }, { status: 403 });
    const d1 = await getD1(), permissions = portal.permissions;
    const asset = url.searchParams.get("asset"), assetId = url.searchParams.get("id");
    if (asset && assetId) {
      if (asset === "document") {
        const row = await d1.prepare(`SELECT project_id AS projectId, category, file_name AS fileName,
          storage_key AS storageKey, content_type AS contentType, size FROM documents WHERE id=?`).bind(assetId).first<{
          projectId: string; category: string; fileName: string; storageKey: string; contentType: string; size: number;
        }>();
        if (!row || row.projectId !== portal.projectId) return Response.json({ error: "File not found" }, { status: 404 });
        const needed = documentPermission(row.category);
        if (!needed || !allowed(permissions, needed)) return Response.json({ error: "This portal cannot view that file" }, { status: 403 });
        const object = await (await getR2()).get(row.storageKey);
        if (!object) return Response.json({ error: "Stored file not found" }, { status: 404 });
        const inline = row.contentType === "application/pdf" || row.contentType.startsWith("image/");
        return new Response(object.body, { headers: {
          "content-type": row.contentType, "content-length": String(row.size),
          "content-disposition": `${inline ? "inline" : "attachment"}; filename="${safeFileName(row.fileName)}"`,
          "cache-control": "private, no-store", "x-content-type-options": "nosniff",
        }});
      }
      if (asset === "daily-photo" && allowed(permissions, "daily_reports") && allowed(permissions, "photos")) {
        const row = await d1.prepare(`SELECT project_id AS projectId, file_name AS fileName, storage_key AS storageKey,
          content_type AS contentType, size FROM daily_report_photos WHERE id=?`).bind(assetId).first<{
          projectId: string; fileName: string; storageKey: string; contentType: string; size: number;
        }>();
        if (!row || row.projectId !== portal.projectId) return Response.json({ error: "Photo not found" }, { status: 404 });
        const object = await (await getR2()).get(row.storageKey);
        if (!object) return Response.json({ error: "Stored photo not found" }, { status: 404 });
        return new Response(object.body, { headers: { "content-type": row.contentType, "content-length": String(row.size), "content-disposition": `inline; filename="${safeFileName(row.fileName)}"`, "cache-control": "private, no-store", "x-content-type-options": "nosniff" }});
      }
      return Response.json({ error: "This portal cannot view that file" }, { status: 403 });
    }

    const project = await d1.prepare(`SELECT id, job_number AS jobNumber, claim_number AS claimNumber, carrier, name, address,
      loss_type AS lossType, status, replacement_cost AS replacementCost, actual_cash_value AS actualCashValue,
      superintendent_id AS superintendentId, project_managers AS projectManagers, target_start AS targetStart
      FROM projects WHERE id=?`).bind(portal.projectId).first<Record<string, unknown>>();
    if (!project) return Response.json({ error: "Project not found" }, { status: 404 });
    const response: Record<string, unknown> = {
      portal: { type: portal.portalType, recipientName: portal.recipientName, permissions },
      project: { id: project.id, name: project.name },
    };
    if (allowed(permissions, "overview")) response.overview = { jobNumber: project.jobNumber, address: project.address, status: project.status, targetStart: project.targetStart };
    if (allowed(permissions, "claim_details")) response.claimDetails = { claimNumber: project.claimNumber, carrier: project.carrier, lossType: project.lossType };
    if (allowed(permissions, "team_contacts")) response.team = { projectManagers: projectManagerNames(project.projectManagers), superintendent: superintendentName(String(project.superintendentId || "")) };

    const needsTasks = ["scope_summary", "scope_details", "schedule", "lookahead", "materials"].some(key => permissions[key]);
    let taskRows: Array<Record<string, unknown>> = [];
    if (needsTasks) {
      const result = await d1.prepare(`SELECT id, source_type AS sourceType, source_line_item AS sourceLineItem, room, trade,
        description, quantity, unit, unit_price AS unitPrice, tax, overhead_profit AS overheadProfit, budget,
        actual_cash_value AS actualCashValue, status, assigned_to AS assignedTo,
        planned_start AS plannedStart, planned_finish AS plannedFinish FROM tasks WHERE project_id=? ORDER BY planned_start, trade, source_line_item`).bind(portal.projectId).all();
      taskRows = (result.results || []) as unknown as Array<Record<string, unknown>>;
    }
    const tradeMap = new Map<string, { trade: string; value: number; itemCount: number; completeCount: number; start: string; finish: string; assignedTo: string }>();
    for (const task of taskRows) {
      const trade = String(task.trade || "General"), current = tradeMap.get(trade) || { trade, value: 0, itemCount: 0, completeCount: 0, start: String(task.plannedStart || ""), finish: String(task.plannedFinish || ""), assignedTo: "" };
      current.value += Number(task.budget || 0); current.itemCount += 1; if (task.status === "Complete") current.completeCount += 1;
      if (String(task.plannedStart || "") < current.start) current.start = String(task.plannedStart || "");
      if (String(task.plannedFinish || "") > current.finish) current.finish = String(task.plannedFinish || "");
      if (!current.assignedTo && task.assignedTo) current.assignedTo = String(task.assignedTo);
      tradeMap.set(trade, current);
    }
    const trades = [...tradeMap.values()].sort((a, b) => a.start.localeCompare(b.start));
    if (allowed(permissions, "scope_summary")) response.scopeSummary = { total: taskRows.reduce((sum, row) => sum + Number(row.budget || 0), 0), itemCount: taskRows.length, trades };
    if (allowed(permissions, "scope_details")) response.scopeDetails = taskRows.map(row => ({ id: row.id, sourceType: row.sourceType, sourceLineItem: row.sourceLineItem, room: row.room, trade: row.trade, description: row.description, quantity: row.quantity, unit: row.unit, value: row.budget, status: row.status }));
    if (allowed(permissions, "schedule")) response.schedule = trades;
    if (allowed(permissions, "lookahead")) {
      const start = new Date().toISOString().slice(0, 10), end = addDays(new Date(`${start}T00:00:00Z`), 20);
      response.lookahead = { start, end, trades: trades.filter(row => row.finish >= start && row.start <= end) };
    }
    if (allowed(permissions, "materials")) response.materials = buildMaterialTakeoff(taskRows as unknown as MaterialTask[]);

    if (allowed(permissions, "milestones")) {
      const result = await d1.prepare(`SELECT id, trade, title, target_date AS targetDate, status, notes
        FROM project_milestones WHERE project_id=? ORDER BY sort_order, target_date`).bind(portal.projectId).all();
      response.milestones = result.results || [];
    }
    if (allowed(permissions, "financial_summary")) {
      const totals = await d1.prepare(`SELECT COALESCE(SUM(billed_amount),0) AS billed,
        COALESCE(SUM(paid_amount),0) AS paid FROM project_billing WHERE project_id=?`).bind(portal.projectId).first<{ billed: number; paid: number }>();
      response.financialSummary = { contractValue: Number(project.replacementCost || 0), billed: Number(totals?.billed || 0), paid: Number(totals?.paid || 0), outstanding: Number(totals?.billed || 0) - Number(totals?.paid || 0) };
    }
    if (allowed(permissions, "daily_reports")) {
      const reportsResult = await d1.prepare(`SELECT id, report_date AS reportDate, crew_count AS crewCount,
        work_performed AS workPerformed, deliveries, issues, safety_clear AS safetyClear, submitted_by AS submittedBy,
        submitted_at AS submittedAt FROM daily_reports WHERE project_id=? ORDER BY report_date DESC`).bind(portal.projectId).all();
      const reports = (reportsResult.results || []) as unknown as Array<Record<string, unknown>>;
      if (allowed(permissions, "photos") && reports.length) {
        const photosResult = await d1.prepare(`SELECT id, report_id AS reportId, file_name AS fileName, content_type AS contentType
          FROM daily_report_photos WHERE project_id=? ORDER BY uploaded_at`).bind(portal.projectId).all();
        const photos = (photosResult.results || []) as unknown as Array<Record<string, unknown>>;
        response.dailyReports = reports.map(report => ({ ...report, safetyClear: Boolean(report.safetyClear), photos: photos.filter(photo => photo.reportId === report.id) }));
      } else response.dailyReports = reports.map(report => ({ ...report, safetyClear: Boolean(report.safetyClear), photos: [] }));
    }
    const documentKeys: PortalPermission[] = ["photos", "documents_general", "estimates", "change_orders", "statements_of_work", "billing_documents"];
    if (documentKeys.some(key => allowed(permissions, key))) {
      const result = await d1.prepare(`SELECT id, category, title, file_name AS fileName, content_type AS contentType,
        size, uploaded_at AS uploadedAt FROM documents WHERE project_id=? ORDER BY uploaded_at DESC`).bind(portal.projectId).all();
      response.documents = ((result.results || []) as unknown as Array<Record<string, unknown>>).filter(document => {
        const needed = documentPermission(String(document.category || "")); return needed && allowed(permissions, needed);
      });
    }
    if (allowed(permissions, "project_notes")) {
      const result = await d1.prepare(`SELECT id, author_type AS authorType, author_name AS authorName, body,
        created_at AS createdAt FROM portal_notes WHERE project_id=? AND channel=? ORDER BY created_at ASC`).bind(portal.projectId, portal.portalType).all();
      response.notes = result.results || [];
    }
    await d1.prepare("UPDATE project_portals SET last_accessed_at=CURRENT_TIMESTAMP WHERE id=?").bind(portal.id).run();
    return Response.json(response, { headers: { "cache-control": "private, no-store" } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to load project portal" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { token?: string; note?: string }, portal = await resolvePortal(body.token || "");
    if (!portal) return Response.json({ error: "This portal link is invalid or has been revoked" }, { status: 403 });
    if (!portal.permissions.project_notes) return Response.json({ error: "Notes are not enabled for this portal" }, { status: 403 });
    const note = body.note?.trim() || "";
    if (!note) return Response.json({ error: "Write an update before posting" }, { status: 400 });
    if (note.length > 5000) return Response.json({ error: "Updates are limited to 5,000 characters" }, { status: 400 });
    const d1 = await getD1(), id = crypto.randomUUID();
    await d1.prepare(`INSERT INTO portal_notes (id, project_id, channel, author_type, author_name, body)
      VALUES (?, ?, ?, ?, ?, ?)`).bind(id, portal.projectId, portal.portalType, portal.portalType, portal.recipientName || portal.portalType, note).run();
    const result = await d1.prepare(`SELECT id, author_type AS authorType, author_name AS authorName, body,
      created_at AS createdAt FROM portal_notes WHERE project_id=? AND channel=? ORDER BY created_at ASC`).bind(portal.projectId, portal.portalType).all();
    return Response.json({ notes: result.results || [] }, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to post update" }, { status: 500 });
  }
}
