import { desc } from "drizzle-orm";
import { PDFDocument, StandardFonts, rgb, type PDFImage, type PDFPage, type PDFFont } from "pdf-lib";
import { getD1, getDb } from "../../../db/index.ts";
import { documents, projectCosts, projects, tasks } from "../../../db/schema.ts";
import { drawRhinoReportLogo, embedRhinoReportLogo } from "../../../lib/pdf-brand.ts";
import { accessibleProjectIds, requireAppUser } from "../../../lib/server-auth.ts";

const ORANGE = rgb(246 / 255, 139 / 255, 51 / 255);
const CHARCOAL = rgb(61 / 255, 61 / 255, 63 / 255);
const MUTED = rgb(116 / 255, 116 / 255, 120 / 255);
const LINE = rgb(230 / 255, 228 / 255, 225 / 255);
const PALETTE = [ORANGE, CHARCOAL, rgb(.25, .48, .35), rgb(.32, .48, .68), rgb(.63, .38, .65), rgb(.78, .55, .24), rgb(.42, .42, .44), rgb(.76, .31, .25)];

let statisticsReady: Promise<void> | null = null;

async function ensureStatisticsTables() {
  if (statisticsReady) return statisticsReady;
  statisticsReady = (async () => {
    const d1 = await getD1();
    await d1.batch([
      d1.prepare(`CREATE TABLE IF NOT EXISTS daily_reports (
        id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL, report_date TEXT NOT NULL,
        weather TEXT NOT NULL, temperature TEXT NOT NULL DEFAULT '', crew_count INTEGER NOT NULL DEFAULT 0,
        work_performed TEXT NOT NULL DEFAULT '', deliveries TEXT NOT NULL DEFAULT '', issues TEXT NOT NULL DEFAULT '',
        safety_clear INTEGER NOT NULL DEFAULT 1, submitted_by TEXT NOT NULL,
        submitted_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`),
      d1.prepare(`CREATE TABLE IF NOT EXISTS project_milestones (
        id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL, trade TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL, target_date TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Not Started',
        notes TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`),
      d1.prepare(`CREATE TABLE IF NOT EXISTS scope_imports (
        id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL, document_id TEXT NOT NULL UNIQUE,
        import_type TEXT NOT NULL, replacement_cost REAL NOT NULL DEFAULT 0,
        actual_cash_value REAL NOT NULL DEFAULT 0, item_count INTEGER NOT NULL DEFAULT 0,
        imported_by TEXT NOT NULL, imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
      )`),
      d1.prepare(`CREATE TABLE IF NOT EXISTS project_costs (
        id TEXT PRIMARY KEY NOT NULL, project_id TEXT NOT NULL, cost_type TEXT NOT NULL,
        trade TEXT NOT NULL DEFAULT '', vendor TEXT NOT NULL DEFAULT '', description TEXT NOT NULL,
        amount REAL NOT NULL, cost_date TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Committed',
        contract_applied INTEGER NOT NULL DEFAULT 0, created_by TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
      )`),
      d1.prepare("CREATE INDEX IF NOT EXISTS project_costs_project_idx ON project_costs (project_id, cost_date)"),
      d1.prepare("CREATE INDEX IF NOT EXISTS project_costs_type_idx ON project_costs (project_id, cost_type)"),
    ]);
    const costInfo=await d1.prepare("PRAGMA table_info(project_costs)").all();
    const costColumns=new Set(((costInfo.results??[]) as unknown as Array<{name:string}>).map(column=>column.name));
    if(!costColumns.has("contract_applied"))await d1.prepare("ALTER TABLE project_costs ADD COLUMN contract_applied INTEGER NOT NULL DEFAULT 0").run();
  })().catch(error => {
    statisticsReady = null;
    throw error;
  });
  return statisticsReady;
}

type DailyReportRow = {
  id: string; projectId: string; reportDate: string; crewCount: number; issues: string;
  safetyClear: number; weather: string; submittedAt: string;
};
type MilestoneRow = { id: string; projectId: string; targetDate: string; status: string; trade: string };
type ImportRow = {
  id: string; projectId: string; importType: string; replacementCost: number;
  actualCashValue: number; itemCount: number; importedAt: string;
};

export async function GET() {
  try {
    const user = await requireAppUser();
    if (user.error) return user.error;
    await ensureStatisticsTables();
    const db = await getDb();
    const d1 = await getD1();
    const allProjects = await db.select().from(projects).orderBy(desc(projects.importedAt));
    const projectIds = await accessibleProjectIds(user);
    const allowedProjects = projectIds ? allProjects.filter(project => projectIds.has(project.id)) : allProjects;
    const allowedIds = new Set(allowedProjects.map(project => project.id));
    const [taskRows, documentRows, costRows, reportResult, milestoneResult, importResult] = await Promise.all([
      db.select().from(tasks),
      db.select({ id: documents.id, projectId: documents.projectId, category: documents.category, size: documents.size, uploadedAt: documents.uploadedAt }).from(documents),
      db.select().from(projectCosts),
      d1.prepare(`SELECT id, project_id AS projectId, report_date AS reportDate, crew_count AS crewCount,
        issues, safety_clear AS safetyClear, weather, submitted_at AS submittedAt FROM daily_reports`).all(),
      d1.prepare(`SELECT id, project_id AS projectId, target_date AS targetDate, status, trade FROM project_milestones`).all(),
      d1.prepare(`SELECT id, project_id AS projectId, import_type AS importType, replacement_cost AS replacementCost,
        actual_cash_value AS actualCashValue, item_count AS itemCount, imported_at AS importedAt FROM scope_imports`).all(),
    ]);
    const reports = (reportResult.results ?? []) as unknown as DailyReportRow[];
    const milestones = (milestoneResult.results ?? []) as unknown as MilestoneRow[];
    const imports = (importResult.results ?? []) as unknown as ImportRow[];
    return Response.json({
      profile: { displayName: user.profile.displayName, role: user.profile.role },
      projects: allowedProjects,
      tasks: taskRows.filter(row => allowedIds.has(row.projectId)),
      documents: documentRows.filter(row => allowedIds.has(row.projectId)),
      costs: costRows.filter(row => allowedIds.has(row.projectId)),
      reports: reports.filter(row => allowedIds.has(row.projectId)),
      milestones: milestones.filter(row => allowedIds.has(row.projectId)),
      imports: imports.filter(row => allowedIds.has(row.projectId)),
    });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to load statistics" }, { status: 500 });
  }
}

type ReportMetric = { label?: string; value?: string; detail?: string; category?: string };
type ReportPoint = { label?: string; value?: number; formatted?: string };
type ReportProject = {
  name?: string; address?: string; projectManager?: string; status?: string; superintendent?: string; value?: string;
  productionBudget?: string; costs?: string; remaining?: string; completion?: string; reports?: number;
};
type ReportRequest = {
  title?: string;
  filters?: string[];
  metrics?: ReportMetric[];
  chart?: { title?: string; type?: string; points?: ReportPoint[] };
  projects?: ReportProject[];
};

function ascii(value: unknown, max = 120) {
  return String(value ?? "")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function clipped(value: string, maxWidth: number, font: PDFFont, size: number) {
  if (font.widthOfTextAtSize(value, size) <= maxWidth) return value;
  let result = value;
  while (result.length > 1 && font.widthOfTextAtSize(`${result}...`, size) > maxWidth) result = result.slice(0, -1);
  return `${result}...`;
}

function drawPageHeader(page: PDFPage, logo: PDFImage, bold: PDFFont, regular: PDFFont, title: string, subtitle: string) {
  page.drawRectangle({ x: 0, y: 552, width: 792, height: 60, color: CHARCOAL });
  page.drawRectangle({ x: 0, y: 552, width: 9, height: 60, color: ORANGE });
  page.drawText("RHINO PROJECT MANAGEMENT (RPM)", { x: 32, y: 585, size: 9, font: bold, color: ORANGE });
  page.drawText(clipped(title, 520, bold, 18), { x: 32, y: 562, size: 18, font: bold, color: rgb(1, 1, 1) });
  page.drawText(clipped(subtitle, 165, regular, 7), { x: 548, y: 562, size: 7, font: regular, color: rgb(.82, .82, .82) });
  drawRhinoReportLogo(page, logo, { x: 730, y: 557, width: 48 });
}

function drawDonut(page: PDFPage, points: Array<{ label: string; value: number }>, bold: PDFFont, regular: PDFFont) {
  const total = points.reduce((sum, point) => sum + Math.max(0, point.value), 0) || 1;
  const centerX = 205;
  const centerY = 328;
  const radius = 93;
  const cumulative: number[] = [];
  points.reduce((sum, point) => { const next = sum + Math.max(0, point.value) / total; cumulative.push(next); return next; }, 0);
  for (let index = 0; index < 150; index += 1) {
    const share = index / 150;
    const segment = Math.max(0, cumulative.findIndex(value => share <= value));
    const angle = (Math.PI * 2 * index) / 150 - Math.PI / 2;
    page.drawCircle({ x: centerX + Math.cos(angle) * radius, y: centerY + Math.sin(angle) * radius, size: 5, color: PALETTE[segment % PALETTE.length] });
  }
  page.drawCircle({ x: centerX, y: centerY, size: 65, color: rgb(1, 1, 1) });
  page.drawText("TOTAL", { x: centerX - 18, y: centerY + 9, size: 8, font: bold, color: MUTED });
  page.drawText(clipped(points.reduce((sum, point) => sum + point.value, 0).toLocaleString("en-US", { maximumFractionDigits: 0 }), 100, bold, 18), { x: centerX - 40, y: centerY - 15, size: 18, font: bold, color: CHARCOAL });
  points.slice(0, 10).forEach((point, index) => {
    const y = 430 - index * 31;
    page.drawRectangle({ x: 390, y: y - 2, width: 10, height: 10, color: PALETTE[index % PALETTE.length] });
    page.drawText(clipped(point.label, 185, regular, 8), { x: 408, y, size: 8, font: regular, color: CHARCOAL });
    page.drawText(`${((point.value / total) * 100).toFixed(1)}%`, { x: 620, y, size: 8, font: bold, color: CHARCOAL });
  });
}

function drawBarOrLine(page: PDFPage, points: Array<{ label: string; value: number; formatted: string }>, type: string, bold: PDFFont, regular: PDFFont) {
  const shown = points.slice(0, 12);
  const max = Math.max(1, ...shown.map(point => Math.max(0, point.value)));
  if (type === "line") {
    const left = 76, bottom = 205, width = 640, height = 245;
    page.drawLine({ start: { x: left, y: bottom }, end: { x: left, y: bottom + height }, thickness: 1, color: LINE });
    page.drawLine({ start: { x: left, y: bottom }, end: { x: left + width, y: bottom }, thickness: 1, color: LINE });
    const coords = shown.map((point, index) => ({
      x: left + (shown.length === 1 ? width / 2 : index * width / (shown.length - 1)),
      y: bottom + (Math.max(0, point.value) / max) * height,
      point,
    }));
    coords.forEach((coord, index) => {
      if (index) page.drawLine({ start: coords[index - 1], end: coord, thickness: 3, color: ORANGE });
      page.drawCircle({ x: coord.x, y: coord.y, size: 5, color: CHARCOAL, borderColor: rgb(1, 1, 1), borderWidth: 1.5 });
      page.drawText(clipped(coord.point.label, 72, regular, 7), { x: coord.x - 28, y: bottom - 22, size: 7, font: regular, color: MUTED });
      page.drawText(clipped(coord.point.formatted, 72, bold, 7), { x: coord.x - 24, y: coord.y + 10, size: 7, font: bold, color: CHARCOAL });
    });
    return;
  }
  shown.forEach((point, index) => {
    const y = 450 - index * 29;
    const barWidth = Math.max(2, 470 * Math.max(0, point.value) / max);
    page.drawText(clipped(point.label, 140, regular, 8), { x: 52, y, size: 8, font: regular, color: CHARCOAL });
    page.drawRectangle({ x: 198, y: y - 2, width: 470, height: 11, color: rgb(.95, .94, .93) });
    page.drawRectangle({ x: 198, y: y - 2, width: barWidth, height: 11, color: index === 0 ? ORANGE : CHARCOAL });
    page.drawText(clipped(point.formatted, 92, bold, 8), { x: 679, y, size: 8, font: bold, color: CHARCOAL });
  });
}

export async function POST(request: Request) {
  try {
    const user = await requireAppUser();
    if (user.error) return user.error;
    const body = await request.json() as ReportRequest;
    const metrics = (body.metrics ?? []).slice(0, 60).map(metric => ({
      label: ascii(metric.label, 60), value: ascii(metric.value, 40), detail: ascii(metric.detail, 100), category: ascii(metric.category, 30),
    }));
    if (!metrics.length) return Response.json({ error: "Select at least one metric" }, { status: 400 });
    const chartPoints = (body.chart?.points ?? []).slice(0, 20).map(point => ({
      label: ascii(point.label, 50), value: Number(point.value) || 0, formatted: ascii(point.formatted, 30),
    }));
    const reportProjects = (body.projects ?? []).slice(0, 100);
    const pdf = await PDFDocument.create();
    pdf.setTitle(ascii(body.title, 100) || "RPM Statistics Report");
    pdf.setAuthor("Rhino Project Management (RPM)");
    pdf.setCreator("RPM Statistics & Reports");
    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const logo = await embedRhinoReportLogo(pdf);
    const generated = new Date().toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Los_Angeles" });
    const title = ascii(body.title, 100) || "Construction performance report";
    let page = pdf.addPage([792, 612]);
    drawPageHeader(page, logo, bold, regular, title, `Generated ${generated} PT`);
    const filterText = (body.filters ?? []).slice(0, 6).map(value => ascii(value, 80)).filter(Boolean).join("  |  ") || "All projects and dates";
    page.drawText(clipped(filterText, 724, regular, 8), { x: 34, y: 532, size: 8, font: regular, color: MUTED });
    let metricIndex = 0;
    while (metricIndex < metrics.length) {
      if (metricIndex && metricIndex % 18 === 0) {
        page = pdf.addPage([792, 612]);
        drawPageHeader(page, logo, bold, regular, title, "Selected metrics - continued");
      }
      const localIndex = metricIndex % 18;
      const column = localIndex % 3;
      const row = Math.floor(localIndex / 3);
      const x = 34 + column * 244;
      const y = 505 - row * 73;
      const metric = metrics[metricIndex];
      page.drawRectangle({ x, y: y - 53, width: 226, height: 60, color: rgb(.985, .98, .97), borderColor: LINE, borderWidth: .7 });
      page.drawText(clipped(metric.category.toUpperCase(), 190, bold, 6.5), { x: x + 12, y: y - 8, size: 6.5, font: bold, color: ORANGE });
      page.drawText(clipped(metric.label, 198, regular, 8), { x: x + 12, y: y - 22, size: 8, font: regular, color: MUTED });
      page.drawText(clipped(metric.value, 198, bold, 16), { x: x + 12, y: y - 41, size: 16, font: bold, color: CHARCOAL });
      page.drawText(clipped(metric.detail, 198, regular, 5.5), { x: x + 12, y: y - 51, size: 5.5, font: regular, color: MUTED });
      metricIndex += 1;
    }

    if (chartPoints.length) {
      page = pdf.addPage([792, 612]);
      const chartTitle = ascii(body.chart?.title, 100) || "Selected chart";
      drawPageHeader(page, logo, bold, regular, title, `Chart: ${chartTitle}`);
      page.drawText(chartTitle, { x: 40, y: 518, size: 14, font: bold, color: CHARCOAL });
      page.drawText(`Visualization: ${ascii(body.chart?.type, 20) || "bar"}`, { x: 40, y: 501, size: 8, font: regular, color: MUTED });
      if (body.chart?.type === "donut") drawDonut(page, chartPoints, bold, regular);
      else drawBarOrLine(page, chartPoints, body.chart?.type === "line" ? "line" : "bar", bold, regular);
    }

    for (let offset = 0; offset < reportProjects.length; offset += 14) {
      page = pdf.addPage([792, 612]);
      drawPageHeader(page, logo, bold, regular, title, "Project performance register");
      const headers = ["PROJECT", "STATUS", "SUPERINTENDENT", "JOB VALUE", "70% BUDGET", "COSTS", "REMAINING", "COMPLETE", "REPORTS"];
      const widths = [208, 60, 80, 70, 70, 65, 70, 55, 35];
      let x = 34;
      headers.forEach((header, index) => {
        page.drawText(header, { x, y: 522, size: 6.5, font: bold, color: MUTED });
        x += widths[index];
      });
      reportProjects.slice(offset, offset + 14).forEach((project, index) => {
        const y = 498 - index * 31;
        page.drawLine({ start: { x: 34, y: y - 12 }, end: { x: 758, y: y - 12 }, thickness: .5, color: LINE });
        page.drawText(clipped(ascii(project.name,60),widths[0]-8,bold,7.5),{x:34,y:y+2,size:7.5,font:bold,color:CHARCOAL});
        page.drawText(clipped(`${ascii(project.address,45)} | PM: ${ascii(project.projectManager,35)}`,widths[0]-8,regular,5.5),{x:34,y:y-8,size:5.5,font:regular,color:MUTED});
        const values = [project.status, project.superintendent, project.value, project.productionBudget, project.costs, project.remaining, project.completion, project.reports];
        let cellX = 34 + widths[0];
        values.forEach((value, valueIndex) => {
          const width=widths[valueIndex+1],cell = ascii(value, 50);
          page.drawText(clipped(cell, width - 8, valueIndex > 1 ? bold : regular, 7.2), { x: cellX, y, size: 7.2, font: valueIndex > 1 ? bold : regular, color: CHARCOAL });
          cellX += width;
        });
      });
    }

    const pages = pdf.getPages();
    pages.forEach((pdfPage, index) => {
      pdfPage.drawLine({ start: { x: 34, y: 28 }, end: { x: 758, y: 28 }, thickness: .5, color: LINE });
      pdfPage.drawText("Rhino Restores | Rhino Project Management", { x: 34, y: 14, size: 6.5, font: regular, color: MUTED });
      pdfPage.drawText(`Page ${index + 1} of ${pages.length}`, { x: 710, y: 14, size: 6.5, font: regular, color: MUTED });
    });
    const bytes = await pdf.save();
    const fileName = `${ascii(title, 70).replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "rpm-statistics-report"}.pdf`;
    return new Response(bytes, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${fileName}"`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to generate PDF report" }, { status: 500 });
  }
}
