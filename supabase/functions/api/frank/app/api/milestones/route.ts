import { getD1 } from "../../../db/index.ts";
import { requireProjectAccess } from "../../../lib/server-auth.ts";

const STATUSES = [
  "Not Started",
  "In Progress",
  "In Progress · 25%",
  "In Progress · 50%",
  "In Progress · 75%",
  "Complete",
];
let milestonesReady: Promise<void> | null = null;

type MilestoneRow = {
  id: string;
  projectId: string;
  trade: string;
  title: string;
  targetDate: string;
  status: string;
  notes: string;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

async function ensureMilestonesTable() {
  if (milestonesReady) return milestonesReady;
  milestonesReady = (async () => {
    const d1 = await getD1();
    await d1.batch([
      d1.prepare(`CREATE TABLE IF NOT EXISTS project_milestones (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL,
        trade TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        target_date TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Not Started',
        notes TEXT NOT NULL DEFAULT '',
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`),
      d1.prepare(
        "CREATE INDEX IF NOT EXISTS project_milestones_project_idx ON project_milestones (project_id, sort_order)",
      ),
    ]);
  })().catch((error) => {
    milestonesReady = null;
    throw error;
  });
  return milestonesReady;
}

async function seedTradeMilestones(projectId: string) {
  const d1 = await getD1();
  const tradeResult = await d1
    .prepare(
      `SELECT trade, MIN(planned_start) AS plannedStart, MAX(planned_finish) AS plannedFinish,
    COUNT(*) AS taskCount, SUM(CASE WHEN status = 'Complete' THEN 1 ELSE 0 END) AS completeCount
    FROM tasks WHERE project_id = ? GROUP BY trade ORDER BY plannedStart, trade`,
    )
    .bind(projectId)
    .all();
  const existingResult = await d1
    .prepare("SELECT id FROM project_milestones WHERE project_id = ? LIMIT 1")
    .bind(projectId)
    .all();
  if ((existingResult.results ?? []).length) return;
  const trades = (tradeResult.results ?? []) as unknown as Array<{
    trade: string;
    plannedStart: string;
    plannedFinish: string;
    taskCount: number;
    completeCount: number;
  }>;
  for (let index = 0; index < trades.length; index++) {
    const trade = trades[index];
    const ratio = trade.taskCount ? trade.completeCount / trade.taskCount : 0;
    const status =
      ratio >= 1
        ? "Complete"
        : ratio >= 0.75
          ? "In Progress · 75%"
          : ratio >= 0.5
            ? "In Progress · 50%"
            : ratio > 0
              ? "In Progress · 25%"
              : "Not Started";
    await d1
      .prepare(
        `INSERT INTO project_milestones
      (id, project_id, trade, title, target_date, status, notes, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        crypto.randomUUID(),
        projectId,
        trade.trade,
        `${trade.trade} complete`,
        trade.plannedFinish || "",
        status,
        `Auto-created from ${trade.taskCount} imported scope item${trade.taskCount === 1 ? "" : "s"}.`,
        index + 1,
      )
      .run();
  }
}

async function listMilestones(projectId: string) {
  const d1 = await getD1();
  const result = await d1
    .prepare(
      `SELECT id, project_id AS projectId, trade, title, target_date AS targetDate, status, notes,
    sort_order AS sortOrder, created_at AS createdAt, updated_at AS updatedAt
    FROM project_milestones WHERE project_id = ? ORDER BY sort_order, target_date, created_at`,
    )
    .bind(projectId)
    .all();
  return (result.results ?? []) as unknown as MilestoneRow[];
}

export async function GET(request: Request) {
  try {
    await ensureMilestonesTable();
    const projectId = new URL(request.url).searchParams.get("projectId");
    if (!projectId)
      return Response.json(
        { error: "Project id is required" },
        { status: 400 },
      );
    const access = await requireProjectAccess(projectId);
    if (access.error) return access.error;
    await seedTradeMilestones(projectId);
    return Response.json({ milestones: await listMilestones(projectId) });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to load milestones",
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  try {
    await ensureMilestonesTable();
    const body = (await request.json()) as {
      projectId?: string;
      trade?: string;
      title?: string;
      targetDate?: string;
      status?: string;
      notes?: string;
    };
    if (!body.projectId || !body.title?.trim())
      return Response.json(
        { error: "Project and milestone title are required" },
        { status: 400 },
      );
    const access = await requireProjectAccess(body.projectId);
    if (access.error) return access.error;
    const d1 = await getD1();
    const orderRow = await d1
      .prepare(
        "SELECT COALESCE(MAX(sort_order), 0) + 1 AS nextOrder FROM project_milestones WHERE project_id = ?",
      )
      .bind(body.projectId)
      .first<{ nextOrder: number }>();
    const id = crypto.randomUUID();
    await d1
      .prepare(
        `INSERT INTO project_milestones
      (id, project_id, trade, title, target_date, status, notes, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        id,
        body.projectId,
        body.trade?.trim() || "",
        body.title.trim(),
        body.targetDate || "",
        STATUSES.includes(body.status || "") ? body.status : "Not Started",
        body.notes?.trim() || "",
        orderRow?.nextOrder ?? 1,
      )
      .run();
    const milestone = (await listMilestones(body.projectId)).find(
      (row) => row.id === id,
    );
    return Response.json({ milestone }, { status: 201 });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to add milestone",
      },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    await ensureMilestonesTable();
    const body = (await request.json()) as {
      id?: string;
      title?: string;
      targetDate?: string;
      status?: string;
      notes?: string;
    };
    if (!body.id)
      return Response.json(
        { error: "Milestone id is required" },
        { status: 400 },
      );
    const d1 = await getD1();
    const current = await d1
      .prepare(
        `SELECT id, project_id AS projectId, trade, title, target_date AS targetDate, status, notes,
      sort_order AS sortOrder, created_at AS createdAt, updated_at AS updatedAt FROM project_milestones WHERE id = ?`,
      )
      .bind(body.id)
      .first<MilestoneRow>();
    if (!current)
      return Response.json({ error: "Milestone not found" }, { status: 404 });
    const access = await requireProjectAccess(current.projectId);
    if (access.error) return access.error;
    const title = body.title?.trim() || current.title;
    const status = STATUSES.includes(body.status || "")
      ? body.status!
      : current.status;
    await d1
      .prepare(
        `UPDATE project_milestones SET title = ?, target_date = ?, status = ?, notes = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`,
      )
      .bind(
        title,
        body.targetDate ?? current.targetDate,
        status,
        body.notes?.trim() ?? current.notes,
        body.id,
      )
      .run();
    const milestone = (await listMilestones(current.projectId)).find(
      (row) => row.id === body.id,
    );
    return Response.json({ milestone });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to update milestone",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    await ensureMilestonesTable();
    const body = (await request.json()) as { id?: string };
    if (!body.id)
      return Response.json(
        { error: "Milestone id is required" },
        { status: 400 },
      );
    const d1 = await getD1();
    const current = await d1
      .prepare(
        "SELECT project_id AS projectId FROM project_milestones WHERE id = ?",
      )
      .bind(body.id)
      .first<{ projectId: string }>();
    if (!current)
      return Response.json({ error: "Milestone not found" }, { status: 404 });
    const access = await requireProjectAccess(current.projectId);
    if (access.error) return access.error;
    await d1
      .prepare("DELETE FROM project_milestones WHERE id = ?")
      .bind(body.id)
      .run();
    return Response.json({ deleted: body.id });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to delete milestone",
      },
      { status: 500 },
    );
  }
}
