import { and, asc, desc, eq } from "drizzle-orm";
import { getD1, getDb, getR2 } from "../../../db/index.ts";
import { documents, projects, tasks, users } from "../../../db/schema.ts";
import { isManagerRole } from "../../../lib/access-policy.ts";
import {
  accessibleProjectIds,
  requireAppUser,
  requireProjectAccess,
} from "../../../lib/server-auth.ts";
import {
  isSuperintendentId,
  superintendentIdForDisplayName,
} from "../../../lib/superintendents.ts";
import { classifyTrade } from "../../../lib/trades.ts";

const tradeMap: Record<string, string> = {
  FCW: "Flooring",
  FCV: "Flooring",
  FNC: "Finish Carpentry",
  PNT: "Painting",
  DRY: "Drywall",
  DOR: "Doors",
  APP: "Appliances",
  CON: "Contents",
  PLM: "Plumbing",
  CAB: "Cabinetry",
  FNH: "Finish Hardware",
  DMO: "Demolition",
  WTR: "Mitigation",
  ELE: "Electrical",
  HVC: "HVAC",
  INS: "Insulation",
  RFG: "Roofing",
  SDG: "Siding",
  WDS: "Windows",
  CTR: "Countertops",
  CLN: "Cleaning",
  FRM: "Framing",
  MAS: "Masonry",
};

let schemaReady: Promise<void> | null = null;

async function ensureDatabaseCompatibility() {
  if (schemaReady) return schemaReady;
  schemaReady = (async () => {
    const d1 = await getD1();
    const requiredColumns: Record<
      string,
      Array<{ name: string; sql: string }>
    > = {
      projects: [
        {
          name: "measurements",
          sql: "ALTER TABLE projects ADD COLUMN measurements TEXT NOT NULL DEFAULT '{}'",
        },
        {
          name: "superintendent_id",
          sql: "ALTER TABLE projects ADD COLUMN superintendent_id TEXT NOT NULL DEFAULT ''",
        },
        {
          name: "job_number",
          sql: "ALTER TABLE projects ADD COLUMN job_number TEXT NOT NULL DEFAULT ''",
        },
        {
          name: "claim_number",
          sql: "ALTER TABLE projects ADD COLUMN claim_number TEXT NOT NULL DEFAULT ''",
        },
        {
          name: "carrier",
          sql: "ALTER TABLE projects ADD COLUMN carrier TEXT NOT NULL DEFAULT ''",
        },
        {
          name: "project_managers",
          sql: "ALTER TABLE projects ADD COLUMN project_managers TEXT NOT NULL DEFAULT '[]'",
        },
        {
          name: "current_job_id",
          sql: "ALTER TABLE projects ADD COLUMN current_job_id TEXT NOT NULL DEFAULT ''",
        },
      ],
      tasks: [
        {
          name: "source_document_id",
          sql: "ALTER TABLE tasks ADD COLUMN source_document_id TEXT NOT NULL DEFAULT ''",
        },
        {
          name: "source_type",
          sql: "ALTER TABLE tasks ADD COLUMN source_type TEXT NOT NULL DEFAULT 'Estimate'",
        },
        {
          name: "unit_price",
          sql: "ALTER TABLE tasks ADD COLUMN unit_price REAL NOT NULL DEFAULT 0",
        },
        {
          name: "tax",
          sql: "ALTER TABLE tasks ADD COLUMN tax REAL NOT NULL DEFAULT 0",
        },
        {
          name: "overhead_profit",
          sql: "ALTER TABLE tasks ADD COLUMN overhead_profit REAL NOT NULL DEFAULT 0",
        },
        {
          name: "depreciation",
          sql: "ALTER TABLE tasks ADD COLUMN depreciation REAL NOT NULL DEFAULT 0",
        },
        {
          name: "actual_cash_value",
          sql: "ALTER TABLE tasks ADD COLUMN actual_cash_value REAL NOT NULL DEFAULT 0",
        },
      ],
      current_jobs: [
        {
          name: "project_id",
          sql: "ALTER TABLE current_jobs ADD COLUMN project_id TEXT NOT NULL DEFAULT ''",
        },
      ],
    };

    await d1.batch([
      d1.prepare(`CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        file_name TEXT NOT NULL,
        storage_key TEXT NOT NULL,
        content_type TEXT DEFAULT 'application/octet-stream' NOT NULL,
        size INTEGER DEFAULT 0 NOT NULL,
        uploaded_by TEXT NOT NULL,
        uploaded_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id)
      )`),
      d1.prepare(
        "CREATE INDEX IF NOT EXISTS documents_project_idx ON documents (project_id)",
      ),
      d1.prepare(`CREATE TABLE IF NOT EXISTS current_jobs (
        id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL DEFAULT '', project_managers TEXT NOT NULL DEFAULT '[]', superintendent_id TEXT NOT NULL DEFAULT '',
        client_name TEXT NOT NULL, valuation REAL NOT NULL DEFAULT 0, progress REAL NOT NULL DEFAULT 0, job_update TEXT NOT NULL DEFAULT '',
        lod TEXT NOT NULL DEFAULT '', supplement_needed TEXT NOT NULL DEFAULT '', change_order TEXT NOT NULL DEFAULT '', payment_type TEXT NOT NULL DEFAULT '',
        location TEXT NOT NULL DEFAULT '', priority TEXT NOT NULL DEFAULT '', source_key TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)`),
      d1.prepare(
        "CREATE UNIQUE INDEX IF NOT EXISTS current_jobs_source_idx ON current_jobs (source_key)",
      ),
      d1.prepare(`CREATE TABLE IF NOT EXISTS daily_reports (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL,
        report_date TEXT NOT NULL,
        weather TEXT NOT NULL,
        temperature TEXT NOT NULL DEFAULT '',
        crew_count INTEGER NOT NULL DEFAULT 0,
        work_performed TEXT NOT NULL DEFAULT '',
        deliveries TEXT NOT NULL DEFAULT '',
        issues TEXT NOT NULL DEFAULT '',
        safety_clear INTEGER NOT NULL DEFAULT 1,
        submitted_by TEXT NOT NULL,
        submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`),
      d1.prepare(
        "CREATE INDEX IF NOT EXISTS daily_reports_project_idx ON daily_reports (project_id, report_date)",
      ),
      d1.prepare(`CREATE TABLE IF NOT EXISTS daily_report_photos (
        id TEXT PRIMARY KEY NOT NULL,
        report_id TEXT NOT NULL,
        project_id TEXT NOT NULL,
        file_name TEXT NOT NULL,
        storage_key TEXT NOT NULL,
        content_type TEXT NOT NULL DEFAULT 'image/jpeg',
        size INTEGER NOT NULL DEFAULT 0,
        uploaded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (report_id) REFERENCES daily_reports(id) ON DELETE CASCADE,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`),
      d1.prepare(
        "CREATE INDEX IF NOT EXISTS daily_report_photos_report_idx ON daily_report_photos (report_id)",
      ),
      d1.prepare(
        "CREATE INDEX IF NOT EXISTS daily_report_photos_project_idx ON daily_report_photos (project_id)",
      ),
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
      d1.prepare(`CREATE TABLE IF NOT EXISTS scope_imports (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL,
        document_id TEXT NOT NULL UNIQUE,
        import_type TEXT NOT NULL,
        replacement_cost REAL NOT NULL DEFAULT 0,
        actual_cash_value REAL NOT NULL DEFAULT 0,
        item_count INTEGER NOT NULL DEFAULT 0,
        imported_by TEXT NOT NULL,
        imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
      )`),
      d1.prepare(
        "CREATE INDEX IF NOT EXISTS scope_imports_project_idx ON scope_imports (project_id, import_type)",
      ),
      d1.prepare(`CREATE TABLE IF NOT EXISTS project_costs (
        id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL, cost_type TEXT NOT NULL,
        trade TEXT NOT NULL DEFAULT '', vendor TEXT NOT NULL DEFAULT '', description TEXT NOT NULL,
        amount REAL NOT NULL, cost_date TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Committed',
        contract_applied INTEGER NOT NULL DEFAULT 0, created_by TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`),
      d1.prepare(
        "CREATE INDEX IF NOT EXISTS project_costs_project_idx ON project_costs (project_id, cost_date)",
      ),
      d1.prepare(
        "CREATE INDEX IF NOT EXISTS project_costs_type_idx ON project_costs (project_id, cost_type)",
      ),
    ]);
    const costInfo = await d1.prepare("PRAGMA table_info(project_costs)").all();
    const costColumns = new Set(
      ((costInfo.results ?? []) as unknown as Array<{ name: string }>).map(
        (column) => column.name,
      ),
    );
    if (!costColumns.has("contract_applied"))
      await d1
        .prepare(
          "ALTER TABLE project_costs ADD COLUMN contract_applied INTEGER NOT NULL DEFAULT 0",
        )
        .run();
    await d1.batch([
      d1.prepare(`UPDATE projects SET replacement_cost = MAX(0, replacement_cost - COALESCE((
        SELECT SUM(ABS(amount)) FROM project_costs WHERE project_costs.project_id = projects.id
        AND cost_type = 'Credit' AND contract_applied = 0), 0))
        WHERE EXISTS (SELECT 1 FROM project_costs WHERE project_costs.project_id = projects.id AND cost_type = 'Credit' AND contract_applied = 0)`),
      d1.prepare(
        "UPDATE project_costs SET contract_applied = 1 WHERE cost_type = 'Credit' AND contract_applied = 0",
      ),
    ]);

    for (const [table, definitions] of Object.entries(requiredColumns)) {
      const result = await d1.prepare(`PRAGMA table_info(${table})`).all();
      const columns = (result.results ?? []) as Array<{ name: string }>;
      const existing = new Set(columns.map((column) => column.name));
      for (const definition of definitions) {
        if (existing.has(definition.name)) continue;
        try {
          await d1.prepare(definition.sql).run();
        } catch (error) {
          const message =
            error instanceof Error ? error.message.toLowerCase() : "";
          if (!message.includes("duplicate column")) throw error;
        }
      }
    }
  })().catch((error) => {
    schemaReady = null;
    throw error;
  });
  return schemaReady;
}

async function syncCurrentJobFromProject(project: {
  id: string;
  currentJobId?: string;
  projectManagers?: string;
  superintendentId: string;
  name: string;
  replacementCost: number;
  address: string;
}) {
  const d1 = await getD1();
  const managers = project.projectManagers || "[]";
  let currentJobId = project.currentJobId || "";
  if (!currentJobId) {
    const linked = await d1
      .prepare("SELECT id FROM current_jobs WHERE project_id=? LIMIT 1")
      .bind(project.id)
      .first<{ id: string }>();
    currentJobId = linked?.id || crypto.randomUUID();
  }
  const existing = await d1
    .prepare("SELECT id FROM current_jobs WHERE id=?")
    .bind(currentJobId)
    .first<{ id: string }>();
  if (existing)
    await d1
      .prepare(
        "UPDATE current_jobs SET project_id=?,project_managers=?,superintendent_id=?,client_name=?,valuation=?,location=?,updated_at=CURRENT_TIMESTAMP WHERE id=?",
      )
      .bind(
        project.id,
        managers,
        project.superintendentId,
        project.name,
        project.replacementCost,
        project.address,
        currentJobId,
      )
      .run();
  else {
    const base =
      project.name
        .toLowerCase()
        .replace(/&/g, "and")
        .replace(/[^a-z0-9]+/g, "")
        .replace(/^the/, "") || "job";
    await d1
      .prepare(
        "INSERT INTO current_jobs (id,project_id,project_managers,superintendent_id,client_name,valuation,location,source_key) VALUES (?,?,?,?,?,?,?,?)",
      )
      .bind(
        currentJobId,
        project.id,
        managers,
        project.superintendentId,
        project.name,
        project.replacementCost,
        project.address,
        `${base}-${currentJobId.slice(0, 8)}`,
      )
      .run();
  }
  if (project.currentJobId !== currentJobId)
    await d1
      .prepare("UPDATE projects SET current_job_id=? WHERE id=?")
      .bind(currentJobId, project.id)
      .run();
}

function plannedDate(start: string, offset: number) {
  const date = new Date(`${start}T12:00:00Z`);
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6)
    date.setUTCDate(date.getUTCDate() + 1);
  let workdays = 0;
  while (workdays < offset) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) workdays += 1;
  }
  return date.toISOString().slice(0, 10);
}

function businessDayCount(start: string, finish: string) {
  const cursor = new Date(`${start}T12:00:00Z`);
  const end = new Date(`${finish}T12:00:00Z`);
  let count = 0;
  while (cursor <= end) {
    if (cursor.getUTCDay() !== 0 && cursor.getUTCDay() !== 6) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return Math.max(1, count);
}

const TRADE_SEQUENCE = [
  /demol|mitig|content|removal|tear.?out/i,
  /structur|foundation|concrete|masonry|steel|beam/i,
  /roof|siding|stucco|exterior|window/i,
  /fram|lumber|sheathing/i,
  /rough.?in|plumbing rough|hvac rough|electrical rough/i,
  /^inspection|rough inspection/i,
  /insulat/i,
  /drywall|gypsum/i,
  /prime|paint/i,
  /tile/i,
  /cabinet/i,
  /counter/i,
  /finish carp|trim|millwork|baseboard|interior door/i,
  /floor|carpet|vinyl|wood/i,
  /finish$|plumbing finish|electrical finish|hvac finish/i,
  /appliance/i,
  /touch.?up|punch/i,
  /final inspection/i,
  /clean/i,
];

function tradeRank(trade: string) {
  const rank = TRADE_SEQUENCE.findIndex((pattern) => pattern.test(trade));
  return rank < 0 ? TRADE_SEQUENCE.length : rank;
}

function tradeDuration(trade: string, itemCount: number) {
  const base = /drywall/i.test(trade)
    ? 4
    : /fram|roof|paint|cabinet|floor/i.test(trade)
      ? 3
      : /plumb|electric|hvac|insulat|door|window|finish carp|counter/i.test(
            trade,
          )
        ? 2
        : 1;
  return Math.min(6, Math.max(base, Math.ceil(itemCount / 18)));
}

function buildTradePlan(
  items: Array<{ trade: string; description?: string }>,
  targetStart: string,
) {
  const counts = new Map<string, number>();
  const searchText = new Map<string, string>();
  for (const item of items) {
    counts.set(item.trade, (counts.get(item.trade) ?? 0) + 1);
    searchText.set(
      item.trade,
      `${searchText.get(item.trade) || item.trade} ${item.description || ""}`,
    );
  }
  const trades = [...counts.keys()].sort(
    (a, b) =>
      tradeRank(searchText.get(a) || a) - tradeRank(searchText.get(b) || b) ||
      a.localeCompare(b),
  );
  const plan = new Map<
    string,
    { start: string; finish: string; order: number }
  >();
  let cursor = 0;
  trades.forEach((trade, index) => {
    const duration = tradeDuration(trade, counts.get(trade) ?? 1);
    plan.set(trade, {
      start: plannedDate(targetStart, cursor),
      finish: plannedDate(targetStart, cursor + duration - 1),
      order: index + 1,
    });
    cursor += duration;
  });
  return plan;
}

async function requireUser() {
  const access = await requireAppUser();
  if (access.error) return null;
  return {
    ...access.identity,
    identity: access.identity,
    email: access.email,
    profile: access.profile,
  };
}

async function requireProjectManager(email: string) {
  const db = await getDb();
  const [profile] = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  return profile && isManagerRole(profile.role) ? profile : null;
}

export async function GET(request: Request) {
  try {
    const user = await requireUser();
    if (!user)
      return Response.json({ error: "Sign in required" }, { status: 401 });
    await ensureDatabaseCompatibility();
    const d1 = await getD1();
    await d1
      .prepare(
        `UPDATE projects SET
      replacement_cost = MAX(0, (SELECT COALESCE(SUM(replacement_cost), 0) FROM scope_imports WHERE project_id = projects.id) -
        (SELECT COALESCE(SUM(ABS(amount)), 0) FROM project_costs WHERE project_id = projects.id AND cost_type = 'Credit')),
      actual_cash_value = (SELECT COALESCE(SUM(actual_cash_value), 0) FROM scope_imports WHERE project_id = projects.id)
      WHERE EXISTS (SELECT 1 FROM scope_imports WHERE project_id = projects.id AND import_type = 'Estimate')`,
      )
      .run();
    const db = await getDb();
    const url = new URL(request.url);
    const requestedSuperintendentId = url.searchParams.get("superintendentId");
    const identitySuperintendentId = superintendentIdForDisplayName(
      user.displayName,
    );
    const portalSuperintendentId =
      identitySuperintendentId ||
      (isManagerRole(user.profile.role) &&
      isSuperintendentId(requestedSuperintendentId)
        ? requestedSuperintendentId!
        : "");
    const allProjectRows = await db
      .select()
      .from(projects)
      .orderBy(desc(projects.importedAt));
    const allowedIds = await accessibleProjectIds(user);
    const projectRows = allowedIds
      ? allProjectRows.filter((project) => allowedIds.has(project.id))
      : portalSuperintendentId
        ? allProjectRows.filter(
            (project) => project.superintendentId === portalSuperintendentId,
          )
        : allProjectRows;
    const requestedProject = url.searchParams.get("projectId");
    const activeProjectId =
      requestedProject &&
      projectRows.some((project) => project.id === requestedProject)
        ? requestedProject
        : projectRows[0]?.id;
    const [project] = activeProjectId
      ? await db
          .select()
          .from(projects)
          .where(eq(projects.id, activeProjectId))
          .limit(1)
      : [];
    if (activeProjectId) {
      let existingTasks = await db
        .select()
        .from(tasks)
        .where(eq(tasks.projectId, activeProjectId));
      const forceDescriptionClassification =
        existingTasks.length > 1 &&
        new Set(existingTasks.map((task) => task.trade)).size === 1;
      let reclassified = false;
      for (const task of existingTasks) {
        const classified = classifyTrade(
          "",
          forceDescriptionClassification ? "" : task.trade,
          task.description,
        );
        if (classified !== task.trade) {
          reclassified = true;
          await db
            .update(tasks)
            .set({
              trade: classified,
              updatedBy: user.email,
              updatedAt: new Date().toISOString(),
            })
            .where(eq(tasks.id, task.id));
        }
      }
      if (reclassified && project) {
        existingTasks = await db
          .select()
          .from(tasks)
          .where(eq(tasks.projectId, activeProjectId));
        const plan = buildTradePlan(existingTasks, project.targetStart);
        for (const [trade, schedule] of plan) {
          await db
            .update(tasks)
            .set({
              plannedStart: schedule.start,
              plannedFinish: schedule.finish,
              updatedBy: user.email,
              updatedAt: new Date().toISOString(),
            })
            .where(
              and(eq(tasks.projectId, activeProjectId), eq(tasks.trade, trade)),
            );
          await d1
            .prepare(
              "UPDATE project_milestones SET target_date = ?, sort_order = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ? AND trade = ?",
            )
            .bind(schedule.finish, schedule.order, activeProjectId, trade)
            .run();
        }
      }
    }
    const taskRows = activeProjectId
      ? await db
          .select()
          .from(tasks)
          .where(eq(tasks.projectId, activeProjectId))
          .orderBy(asc(tasks.plannedStart), asc(tasks.id))
      : [];
    const [profile] = await db
      .select()
      .from(users)
      .where(eq(users.email, user.email))
      .limit(1);
    return Response.json({
      user: profile,
      project,
      projects: projectRows,
      tasks: taskRows,
      portalSuperintendentId,
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Unable to load RPM" },
      { status: 500 },
    );
  }
}

type ImportItem = {
  sourceLineItem?: number;
  room?: string;
  category?: string;
  trade?: string;
  description?: string;
  quantity?: number;
  unit?: string;
  unitPrice?: number;
  tax?: number;
  overheadProfit?: number;
  total?: number;
  depreciation?: number;
  actualCashValue?: number;
};

export async function POST(request: Request) {
  try {
    const user = await requireUser();
    if (!user)
      return Response.json({ error: "Sign in required" }, { status: 401 });
    await ensureDatabaseCompatibility();
    const db = await getDb();
    const profile = await requireProjectManager(user.email);
    if (!profile) {
      return Response.json(
        { error: "Your role cannot create projects" },
        { status: 403 },
      );
    }

    const body = (await request.json()) as {
      project?: {
        jobNumber?: string;
        claimNumber?: string;
        carrier?: string;
        name?: string;
        address?: string;
        lossType?: string;
        targetStart?: string;
        replacementCost?: number;
        actualCashValue?: number;
        measurements?: Record<string, number>;
        superintendentId?: string;
        projectManagers?: string[];
      };
      items?: ImportItem[];
    };
    const input = body.project;
    if (!input?.name?.trim() || !input.address?.trim() || !input.targetStart) {
      return Response.json(
        { error: "Project name, address, and target start are required" },
        { status: 400 },
      );
    }
    const targetStart = input.targetStart;
    const importItems = (body.items ?? []).filter((item) =>
      item.description?.trim(),
    );
    if (importItems.length > 1000) {
      return Response.json(
        {
          error:
            "This estimate has more than 1,000 scope items. Contact support so we can process it safely.",
        },
        { status: 400 },
      );
    }
    const projectRows = await db
      .select({
        id: projects.id,
        name: projects.name,
        address: projects.address,
        currentJobId: projects.currentJobId,
      })
      .from(projects);
    const year = new Date(`${targetStart}T12:00:00Z`).getUTCFullYear();
    const sequence =
      projectRows.reduce((highest, project) => {
        const match = project.id.match(new RegExp(`^RPMS-${year}-(\\d+)$`));
        return match ? Math.max(highest, Number(match[1])) : highest;
      }, 0) + 1;
    const matchingProject = projectRows.find(
      (project) =>
        project.name.trim().toLowerCase() ===
          input.name!.trim().toLowerCase() &&
        project.address.trim().toLowerCase() ===
          input.address!.trim().toLowerCase(),
    );
    const [matchingTask] = matchingProject
      ? await db
          .select({ id: tasks.id })
          .from(tasks)
          .where(eq(tasks.projectId, matchingProject.id))
          .limit(1)
      : [];
    const projectId =
      matchingProject && !matchingTask
        ? matchingProject.id
        : `RPMS-${year}-${String(sequence).padStart(3, "0")}`;
    const reusingEmptyProject = Boolean(matchingProject && !matchingTask);
    const calculatedTotal = importItems.reduce(
      (sum, item) => sum + (Number(item.total) || 0),
      0,
    );
    const replacementCost = Number(input.replacementCost) || calculatedTotal;
    const actualCashValue = Number(input.actualCashValue) || replacementCost;

    const projectValues = {
      id: projectId,
      jobNumber: input.jobNumber?.trim().slice(0, 80) || "",
      claimNumber: input.claimNumber?.trim().slice(0, 120) || "",
      carrier: input.carrier?.trim().slice(0, 160) || "",
      name: input.name.trim(),
      address: input.address.trim(),
      lossType: input.lossType?.trim() || "Not specified",
      status: "Pre-construction",
      replacementCost,
      actualCashValue,
      measurements: JSON.stringify(input.measurements ?? {}),
      superintendentId: isSuperintendentId(input.superintendentId)
        ? input.superintendentId!
        : "",
      projectManagers: JSON.stringify(
        Array.isArray(input.projectManagers)
          ? [...new Set(input.projectManagers)].slice(0, 5)
          : [],
      ),
      currentJobId: matchingProject?.currentJobId || "",
      targetStart,
    };

    if (reusingEmptyProject) {
      await db
        .update(projects)
        .set(projectValues)
        .where(eq(projects.id, projectId));
    } else {
      await db.insert(projects).values(projectValues);
    }

    const normalizedItems = importItems.map((item) => {
      const category = item.category?.trim() || "GEN";
      return {
        item,
        trade: classifyTrade(category, item.trade, item.description || ""),
      };
    });
    const tradePlan = buildTradePlan(
      normalizedItems.map((row) => ({
        trade: row.trade,
        description: row.item.description,
      })),
      targetStart,
    );
    const rows = normalizedItems.map(({ item, trade }, index) => {
      const schedule = tradePlan.get(trade)!;
      return {
        id: `${projectId}-T-${String(index + 1).padStart(3, "0")}`,
        projectId,
        sourceLineItem: Number(item.sourceLineItem) || index + 1,
        room: item.room?.trim() || "Imported scope",
        trade,
        description: item.description!.trim(),
        quantity: Number(item.quantity) || 0,
        unit: item.unit?.trim() || "",
        unitPrice: Number(item.unitPrice) || 0,
        tax: Number(item.tax) || 0,
        overheadProfit: Number(item.overheadProfit) || 0,
        budget: Number(item.total) || 0,
        depreciation: Number(item.depreciation) || 0,
        actualCashValue:
          Number(item.actualCashValue) || Number(item.total) || 0,
        status: "Not Started",
        priority: (Number(item.total) || 0) >= 500 ? "High" : "Normal",
        assignedTo: "",
        plannedStart: schedule.start,
        plannedFinish: schedule.finish,
        updatedBy: user.email,
      };
    });
    try {
      // Hosted D1 accepts fewer bound parameters per statement than local SQLite.
      // Each imported task binds 22 values, so keep batches below the 100-variable
      // ceiling (4 tasks = 88 values). Larger batches fail even when parsing succeeds.
      for (let index = 0; index < rows.length; index += 4) {
        await db.insert(tasks).values(rows.slice(index, index + 4));
      }
    } catch (error) {
      await db.delete(tasks).where(eq(tasks.projectId, projectId));
      if (!reusingEmptyProject)
        await db.delete(projects).where(eq(projects.id, projectId));
      throw error;
    }
    let [project] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    await syncCurrentJobFromProject(project);
    [project] = await db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    return Response.json({ project, tasks: rows }, { status: 201 });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to create project",
      },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await requireUser();
    if (!user)
      return Response.json({ error: "Sign in required" }, { status: 401 });
    await ensureDatabaseCompatibility();
    const body = (await request.json()) as {
      entity?:
        | "project"
        | "task"
        | "customTask"
        | "tradeSchedule"
        | "tradeStatus"
        | "tradeOrder"
        | "regenerateSchedule";
      id?: string;
      projectId?: string;
      trade?: string;
      trades?: string[];
      name?: string;
      description?: string;
      address?: string;
      lossType?: string;
      targetStart?: string;
      replacementCost?: number;
      actualCashValue?: number;
      status?: string;
      superintendentId?: string;
      projectManagers?: string[];
      jobNumber?: string;
      claimNumber?: string;
      carrier?: string;
      assignedTo?: string;
      plannedStart?: string;
      plannedFinish?: string;
    };
    const db = await getDb();
    if (body.entity === "customTask") {
      if (
        !body.projectId ||
        !body.trade?.trim() ||
        !body.plannedStart ||
        !body.plannedFinish
      )
        return Response.json(
          { error: "Schedule item, start date, and finish date are required" },
          { status: 400 },
        );
      if (body.plannedFinish < body.plannedStart)
        return Response.json(
          { error: "Finish date must be on or after the start date" },
          { status: 400 },
        );
      const access = await requireProjectAccess(body.projectId);
      if (access.error) return access.error;
      const projectTasks = await db
        .select()
        .from(tasks)
        .where(eq(tasks.projectId, body.projectId));
      const sourceLineItem =
        Math.max(0, ...projectTasks.map((task) => task.sourceLineItem || 0)) +
        1;
      const trade = body.trade.trim().slice(0, 120);
      const [created] = await db
        .insert(tasks)
        .values({
          id: `${body.projectId}-CUSTOM-${crypto.randomUUID().slice(0, 8)}`,
          projectId: body.projectId,
          sourceDocumentId: "",
          sourceType: "Custom",
          sourceLineItem,
          room: "Manual schedule",
          trade,
          description: body.description?.trim().slice(0, 500) || trade,
          quantity: 1,
          unit: "EA",
          unitPrice: 0,
          tax: 0,
          overheadProfit: 0,
          budget: 0,
          depreciation: 0,
          actualCashValue: 0,
          status: "Not Started",
          priority: "Normal",
          assignedTo: body.assignedTo?.trim().slice(0, 160) || "",
          plannedStart: body.plannedStart,
          plannedFinish: body.plannedFinish,
          updatedBy: user.email,
          updatedAt: new Date().toISOString(),
        })
        .returning();
      const updated = await db
        .select()
        .from(tasks)
        .where(eq(tasks.projectId, body.projectId))
        .orderBy(asc(tasks.plannedStart), asc(tasks.id));
      return Response.json({ task: created, tasks: updated }, { status: 201 });
    }
    if (body.entity === "tradeStatus") {
      if (
        !body.projectId ||
        !body.trade?.trim() ||
        !["Not Started", "In Progress", "Complete"].includes(body.status || "")
      )
        return Response.json(
          { error: "Project, trade, and valid status are required" },
          { status: 400 },
        );
      const access = await requireProjectAccess(body.projectId);
      if (access.error) return access.error;
      const updated = await db
        .update(tasks)
        .set({
          status: body.status!,
          updatedBy: user.email,
          updatedAt: new Date().toISOString(),
        })
        .where(
          and(
            eq(tasks.projectId, body.projectId),
            eq(tasks.trade, body.trade.trim()),
          ),
        )
        .returning();
      if (!updated.length)
        return Response.json(
          { error: "Trade schedule not found" },
          { status: 404 },
        );
      const d1 = await getD1();
      await d1
        .prepare(
          "UPDATE project_milestones SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ? AND trade = ?",
        )
        .bind(body.status, body.projectId, body.trade.trim())
        .run();
      const projectTasks = await db
        .select()
        .from(tasks)
        .where(eq(tasks.projectId, body.projectId))
        .orderBy(asc(tasks.plannedStart), asc(tasks.id));
      return Response.json({
        tasks: projectTasks,
        updatedItems: updated.length,
      });
    }
    if (body.entity === "tradeOrder") {
      if (!body.projectId || !Array.isArray(body.trades) || !body.trades.length)
        return Response.json(
          { error: "Project and complete trade order are required" },
          { status: 400 },
        );
      const access = await requireProjectAccess(body.projectId);
      if (access.error) return access.error;
      const [project] = await db
        .select({ id: projects.id, targetStart: projects.targetStart })
        .from(projects)
        .where(eq(projects.id, body.projectId))
        .limit(1);
      if (!project)
        return Response.json({ error: "Project not found" }, { status: 404 });
      const projectTasks = await db
        .select()
        .from(tasks)
        .where(eq(tasks.projectId, body.projectId));
      if (!projectTasks.length)
        return Response.json(
          { error: "Import an estimate before ordering the schedule" },
          { status: 400 },
        );
      const groups = Object.values(
        projectTasks.reduce<
          Record<string, { trade: string; start: string; finish: string }>
        >((result, task) => {
          const key = task.trade;
          const group = result[key] || {
            trade: key,
            start: task.plannedStart,
            finish: task.plannedFinish,
          };
          if (task.plannedStart < group.start) group.start = task.plannedStart;
          if (task.plannedFinish > group.finish)
            group.finish = task.plannedFinish;
          result[key] = group;
          return result;
        }, {}),
      );
      const available = new Set(groups.map((group) => group.trade)),
        order = [
          ...new Set(body.trades.map((trade) => trade.trim()).filter(Boolean)),
        ];
      if (
        order.length !== available.size ||
        order.some((trade) => !available.has(trade))
      )
        return Response.json(
          {
            error:
              "The trade order must include every scheduled trade exactly once",
          },
          { status: 400 },
        );
      const durationByTrade = new Map(
        groups.map((group) => [
          group.trade,
          businessDayCount(group.start, group.finish),
        ]),
      );
      const earliest =
        groups
          .map((group) => group.start)
          .filter(Boolean)
          .sort()[0] || project.targetStart;
      const d1 = await getD1();
      let previousFinish = "";
      for (let index = 0; index < order.length; index++) {
        const trade = order[index],
          duration = durationByTrade.get(trade) || 1,
          start =
            index === 0
              ? plannedDate(earliest, 0)
              : plannedDate(previousFinish, 1),
          finish = plannedDate(start, duration - 1);
        await db
          .update(tasks)
          .set({
            plannedStart: start,
            plannedFinish: finish,
            updatedBy: user.email,
            updatedAt: new Date().toISOString(),
          })
          .where(
            and(eq(tasks.projectId, body.projectId), eq(tasks.trade, trade)),
          );
        await d1
          .prepare(
            "UPDATE project_milestones SET target_date = ?, sort_order = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ? AND trade = ?",
          )
          .bind(finish, index + 1, body.projectId, trade)
          .run();
        previousFinish = finish;
      }
      const reordered = await db
        .select()
        .from(tasks)
        .where(eq(tasks.projectId, body.projectId))
        .orderBy(asc(tasks.plannedStart), asc(tasks.id));
      return Response.json({
        tasks: reordered,
        trades: order,
        finish: previousFinish,
      });
    }
    if (body.entity === "tradeSchedule") {
      if (
        !body.projectId ||
        !body.trade?.trim() ||
        !body.plannedStart ||
        !body.plannedFinish
      ) {
        return Response.json(
          { error: "Trade, start date, and finish date are required" },
          { status: 400 },
        );
      }
      if (body.plannedFinish < body.plannedStart)
        return Response.json(
          { error: "Finish date must be on or after the start date" },
          { status: 400 },
        );
      const access = await requireProjectAccess(body.projectId);
      if (access.error) return access.error;
      const projectTasks = await db
        .select()
        .from(tasks)
        .where(eq(tasks.projectId, body.projectId))
        .orderBy(asc(tasks.plannedStart), asc(tasks.id));
      const groups = Object.values(
        projectTasks.reduce<
          Record<string, { trade: string; start: string; finish: string }>
        >((result, task) => {
          const key = task.trade;
          const group = result[key] || {
            trade: key,
            start: task.plannedStart,
            finish: task.plannedFinish,
          };
          if (task.plannedStart < group.start) group.start = task.plannedStart;
          if (task.plannedFinish > group.finish)
            group.finish = task.plannedFinish;
          result[key] = group;
          return result;
        }, {}),
      ).sort(
        (a, b) =>
          a.start.localeCompare(b.start) ||
          tradeRank(a.trade) - tradeRank(b.trade),
      );
      const selectedIndex = groups.findIndex(
        (group) => group.trade === body.trade!.trim(),
      );
      if (selectedIndex < 0)
        return Response.json(
          { error: "Trade schedule not found" },
          { status: 404 },
        );
      const updated = await db
        .update(tasks)
        .set({
          plannedStart: body.plannedStart,
          plannedFinish: body.plannedFinish,
          ...(body.assignedTo !== undefined
            ? { assignedTo: body.assignedTo.trim().slice(0, 160) }
            : {}),
          updatedBy: user.email,
          updatedAt: new Date().toISOString(),
        })
        .where(
          and(
            eq(tasks.projectId, body.projectId),
            eq(tasks.trade, body.trade.trim()),
          ),
        )
        .returning();
      if (!updated.length)
        return Response.json(
          { error: "Trade schedule not found" },
          { status: 404 },
        );
      const d1 = await getD1();
      await d1
        .prepare(
          "UPDATE project_milestones SET target_date = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ? AND trade = ?",
        )
        .bind(body.plannedFinish, body.projectId, body.trade.trim())
        .run();
      let previousFinish = body.plannedFinish;
      for (const group of groups.slice(selectedIndex + 1)) {
        const duration = businessDayCount(group.start, group.finish);
        const nextStart = plannedDate(previousFinish, 1);
        const nextFinish = plannedDate(nextStart, duration - 1);
        await db
          .update(tasks)
          .set({
            plannedStart: nextStart,
            plannedFinish: nextFinish,
            updatedBy: user.email,
            updatedAt: new Date().toISOString(),
          })
          .where(
            and(
              eq(tasks.projectId, body.projectId),
              eq(tasks.trade, group.trade),
            ),
          );
        await d1
          .prepare(
            "UPDATE project_milestones SET target_date = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ? AND trade = ?",
          )
          .bind(nextFinish, body.projectId, group.trade)
          .run();
        previousFinish = nextFinish;
      }
      const cascaded = await db
        .select()
        .from(tasks)
        .where(eq(tasks.projectId, body.projectId))
        .orderBy(asc(tasks.plannedStart), asc(tasks.id));
      return Response.json({
        tasks: cascaded,
        shiftedTrades: Math.max(0, groups.length - selectedIndex - 1),
      });
    }
    if (body.entity === "regenerateSchedule") {
      if (!body.projectId)
        return Response.json(
          { error: "Project id is required" },
          { status: 400 },
        );
      const access = await requireProjectAccess(body.projectId);
      if (access.error) return access.error;
      const [project] = await db
        .select({ id: projects.id, targetStart: projects.targetStart })
        .from(projects)
        .where(eq(projects.id, body.projectId))
        .limit(1);
      if (!project)
        return Response.json({ error: "Project not found" }, { status: 404 });
      let projectTasks = await db
        .select()
        .from(tasks)
        .where(eq(tasks.projectId, body.projectId));
      if (!projectTasks.length)
        return Response.json(
          { error: "Import an estimate before building the trade schedule" },
          { status: 400 },
        );
      const estimateTasks = projectTasks.filter(
        (task) => task.sourceType !== "Custom",
      );
      const forceDescriptionClassification =
        new Set(estimateTasks.map((task) => task.trade)).size === 1;
      for (const task of estimateTasks) {
        const classified = classifyTrade(
          "",
          forceDescriptionClassification ? "" : task.trade,
          task.description,
        );
        if (classified !== task.trade)
          await db
            .update(tasks)
            .set({
              trade: classified,
              updatedBy: user.email,
              updatedAt: new Date().toISOString(),
            })
            .where(eq(tasks.id, task.id));
      }
      projectTasks = await db
        .select()
        .from(tasks)
        .where(eq(tasks.projectId, body.projectId));
      const plan = buildTradePlan(projectTasks, project.targetStart);
      const d1 = await getD1();
      for (const [trade, schedule] of plan) {
        await db
          .update(tasks)
          .set({
            plannedStart: schedule.start,
            plannedFinish: schedule.finish,
            updatedBy: user.email,
            updatedAt: new Date().toISOString(),
          })
          .where(
            and(eq(tasks.projectId, body.projectId), eq(tasks.trade, trade)),
          );
        await d1
          .prepare(
            "UPDATE project_milestones SET target_date = ?, sort_order = ?, updated_at = CURRENT_TIMESTAMP WHERE project_id = ? AND trade = ?",
          )
          .bind(schedule.finish, schedule.order, body.projectId, trade)
          .run();
      }
      const updated = await db
        .select()
        .from(tasks)
        .where(eq(tasks.projectId, body.projectId))
        .orderBy(asc(tasks.plannedStart), asc(tasks.id));
      return Response.json({ tasks: updated });
    }
    if (!body.id)
      return Response.json({ error: "Task id is required" }, { status: 400 });
    if (body.entity === "project") {
      const profile = await requireProjectManager(user.email);
      if (!profile)
        return Response.json(
          { error: "Your role cannot edit projects" },
          { status: 403 },
        );
      if (!body.name?.trim() || !body.address?.trim() || !body.targetStart) {
        return Response.json(
          { error: "Project name, address, and target start are required" },
          { status: 400 },
        );
      }
      const [project] = await db
        .update(projects)
        .set({
          jobNumber: body.jobNumber?.trim().slice(0, 80) || "",
          claimNumber: body.claimNumber?.trim().slice(0, 120) || "",
          carrier: body.carrier?.trim().slice(0, 160) || "",
          name: body.name.trim(),
          address: body.address.trim(),
          lossType: body.lossType?.trim() || "Not specified",
          targetStart: body.targetStart,
          replacementCost: Number(body.replacementCost) || 0,
          actualCashValue:
            Number(body.actualCashValue) || Number(body.replacementCost) || 0,
          status: body.status?.trim() || "Pre-construction",
          superintendentId: isSuperintendentId(body.superintendentId)
            ? body.superintendentId!
            : "",
          projectManagers: JSON.stringify(
            Array.isArray(body.projectManagers)
              ? [...new Set(body.projectManagers)].slice(0, 5)
              : [],
          ),
        })
        .where(eq(projects.id, body.id))
        .returning();
      if (!project)
        return Response.json({ error: "Project not found" }, { status: 404 });
      await syncCurrentJobFromProject(project);
      return Response.json({ project });
    }
    const changes: Record<string, string> = {
      updatedBy: user.email,
      updatedAt: new Date().toISOString(),
    };
    const [existingTask] = await db
      .select({ projectId: tasks.projectId })
      .from(tasks)
      .where(eq(tasks.id, body.id))
      .limit(1);
    if (!existingTask)
      return Response.json({ error: "Task not found" }, { status: 404 });
    const access = await requireProjectAccess(existingTask.projectId);
    if (access.error) return access.error;
    if (body.status) changes.status = body.status;
    if (body.assignedTo !== undefined) changes.assignedTo = body.assignedTo;
    if (body.plannedStart) changes.plannedStart = body.plannedStart;
    if (body.plannedFinish) changes.plannedFinish = body.plannedFinish;
    const [task] = await db
      .update(tasks)
      .set(changes)
      .where(eq(tasks.id, body.id))
      .returning();
    return Response.json({ task });
  } catch (error) {
    return Response.json(
      {
        error: error instanceof Error ? error.message : "Unable to update task",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireUser();
    if (!user)
      return Response.json({ error: "Sign in required" }, { status: 401 });
    await ensureDatabaseCompatibility();
    const profile = await requireProjectManager(user.email);
    if (!profile)
      return Response.json(
        { error: "Your role cannot delete projects" },
        { status: 403 },
      );
    const body = (await request.json()) as { id?: string };
    if (!body.id)
      return Response.json(
        { error: "Project id is required" },
        { status: 400 },
      );
    const db = await getDb();
    const [existing] = await db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, body.id))
      .limit(1);
    if (!existing)
      return Response.json({ error: "Project not found" }, { status: 404 });
    const projectDocuments = await db
      .select({ storageKey: documents.storageKey })
      .from(documents)
      .where(eq(documents.projectId, body.id));
    const d1 = await getD1();
    const reportPhotoResult = await d1
      .prepare(
        "SELECT storage_key AS storageKey FROM daily_report_photos WHERE project_id = ?",
      )
      .bind(body.id)
      .all();
    const reportPhotos = (reportPhotoResult.results ?? []) as unknown as Array<{
      storageKey: string;
    }>;
    const storageKeys = [...projectDocuments, ...reportPhotos].map(
      (item) => item.storageKey,
    );
    if (storageKeys.length) {
      const bucket = await getR2();
      await bucket.delete(storageKeys);
    }
    await d1.batch([
      d1
        .prepare("DELETE FROM scope_imports WHERE project_id = ?")
        .bind(body.id),
      d1.prepare("DELETE FROM documents WHERE project_id = ?").bind(body.id),
      d1
        .prepare("DELETE FROM daily_report_photos WHERE project_id = ?")
        .bind(body.id),
      d1
        .prepare("DELETE FROM daily_reports WHERE project_id = ?")
        .bind(body.id),
      d1
        .prepare("DELETE FROM project_milestones WHERE project_id = ?")
        .bind(body.id),
      d1
        .prepare("DELETE FROM project_costs WHERE project_id = ?")
        .bind(body.id),
      d1.prepare("DELETE FROM current_jobs WHERE project_id = ?").bind(body.id),
      d1.prepare("DELETE FROM tasks WHERE project_id = ?").bind(body.id),
      d1.prepare("DELETE FROM projects WHERE id = ?").bind(body.id),
    ]);
    return Response.json({ deleted: body.id });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error ? error.message : "Unable to delete project",
      },
      { status: 500 },
    );
  }
}
