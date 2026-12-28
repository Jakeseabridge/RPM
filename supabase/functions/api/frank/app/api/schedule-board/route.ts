import { asc, eq, max } from "drizzle-orm";
import { getD1, getDb } from "../../../db/index.ts";
import {
  projects,
  scheduleAssignments as assignments,
  scheduleCrews as crews,
  scheduleJobs as jobs,
} from "../../../db/schema.ts";
import { accessibleProjectIds, requireAppUser } from "../../../lib/server-auth.ts";

const starterCrews = [
  "Clifford", "Juan C.", "Mike", "Hugo", "Jairo", "Fidel", "Gabriel", "Homero",
  "Jhon", "Tony", "Jesus", "Miguel", "Ernesto", "Alex J.", "Alex D.", "Matt B.", "Daniel",
].map((name, index) => ({ id: `crew-${index + 1}`, name, trade: "Field crew", sortOrder: index }));

const starterDirectory = [
  ["BK01", "BK", ""],
  ["OFF", "", ""],
  ["7451", "Gary Overby", "2911 SAN ROCCO CT, TRACY, CA 95376"],
  ["7826", "Sheri Nelson", "1034 W Mariposa Ave, Stockton, CA 95204"],
  ["8074", "Yvonne Sampson", "327 E 8th St, Stockton, CA 95206"],
  ["8272", "Evangelina Sarabia", "332 W Jefferson St, Stockton, CA 95206"],
  ["8293", "IGNACIO RODRIGUEZ & ALLYSON HALL", "2026 WOODBINE AVE, MANTECA, CA 95337"],
  ["8297", "ROSEMARIE KENNEDY", "3318 Mission Rd, Stockton, CA 95204"],
  ["8395", "LLOYD INGRAM", "1733 DOYLE AVE, CERES, CA 95307"],
  ["8466", "Therisa Freitas", "1067 Gladiola Ln, Manteca, CA 95336"],
  ["8509", "VALERIE MARQUEZ", "2938 Litchfield Dr, Stockton, CA 95209"],
  ["8529", "FIRST UNITARIAN UNIVERSAL CHURCH", "2737 Pacific Ave, Stockton, CA 95204"],
  ["8532", "CHUCK HOLLINDER", "13959 Clinton S Ave, Ripon, CA 95366"],
  ["8535", "JOHN GRIFFIN JR. & JEAN MARIE COOPER", "1305 Countryview Dr, Modesto, CA 95356"],
  ["8577", "RANDY FERNANDEZ", "6676 Kaweah Ln, Stockton, CA 95219"],
  ["8581", "Carlos Delgado", "631 Reed Ct, Ripon, CA 95366"],
  ["8583", "ROSEMARIE KENNEDY", "1879 W Alpine Ave, Stockton, CA 95204"],
  ["8584", "RICHARD AGUIRRE", "3900 BROWN AVE, CERES, CA 95307"],
  ["8592", "OSCAR & LIZBETH JIMENEZ", "3813 Almond Grove Ln, Ceres, CA 95307"],
] as const;

const starterIds = ["job-8297", "job-8509", "job-8074", "job-8592", "job-9534", "job-7826", "job-8395", "job-8466", "job-8450", "job-26038", "job-8577", "job-8535"];
type ImportRow = [crewId: string, startDate: string, jobNumber: string, trade: string, duration: number, scheduler: string];
const whiteboardRows: ImportRow[] = [
  ["crew-9","2026-09-07","OFF","LAB",10,"Bob"],
  ["crew-3","2026-09-07","BK01","FRM",10,"Bob"],
  ["crew-3","2026-09-21","BK01","FRM",10,"Bob"],
  ["crew-1","2026-09-09","8297","PNT",1,"Jake"],["crew-1","2026-09-10","8293","PNT",1,"Jake"],["crew-1","2026-09-11","8583","OTHER",6,"Sergio"],["crew-1","2026-09-21","8272","OTHER",3,"Joe"],["crew-1","2026-09-24","8450","OTHER",4,"Sergio"],
  ["crew-2","2026-09-07","8074","DRY",2,"Edgar"],["crew-2","2026-09-10","8509","FRM",2,"Edgar"],["crew-2","2026-09-14","8074","PLM",1,"Edgar"],["crew-2","2026-09-15","24223","OTHER",1,"Bob"],["crew-2","2026-09-16","7826","OTHER",3,"Edgar"],["crew-2","2026-09-21","8074","DRY",3,"Edgar"],["crew-2","2026-09-24","8509","FRM",3,"Edgar"],["crew-2","2026-09-29","7826","APR",1,"Edgar"],["crew-2","2026-09-30","7826","CLN",1,"Edgar"],["crew-2","2026-10-01","8509","CLN",1,"Edgar"],["crew-2","2026-10-02","8509","LAB",1,"Edgar"],
  ["crew-4","2026-09-07","8592","STUCCO",1,"Alice"],["crew-4","2026-09-08","8592","FNC",1,"Alice"],["crew-4","2026-09-09","8272","OTHER",1,"Joe"],["crew-4","2026-09-10","3466","PNT",1,"Alice"],["crew-4","2026-09-11","8535","STUCCO",1,"Jose"],["crew-4","2026-09-14","7826","PLM",1,"Edgar"],["crew-4","2026-09-15","8074","DRY",1,"Edgar"],["crew-4","2026-09-16","8592","DMO",1,"Jose"],["crew-4","2026-09-17","8592","FRM",2,"Jose"],["crew-4","2026-09-21","7826","PLM",3,"Edgar"],["crew-4","2026-09-24","8584","DRY",1,"Jose"],["crew-4","2026-09-25","8584","FRM",1,"Jose"],["crew-4","2026-09-28","8584","PNT",1,"Jose"],["crew-4","2026-09-29","8581","FNC",2,"Jose"],["crew-4","2026-10-01","8395","OTHER",2,"Jose"],
  ["crew-5","2026-09-09","9533","OTHER",1,"Jake"],["crew-5","2026-09-11","8583","OTHER",2,"Sergio"],["crew-5","2026-09-15","8450","FNC",2,"Sergio"],["crew-5","2026-09-17","7826","FNC",2,"Edgar"],["crew-5","2026-09-24","8592","OTHER",1,"Jose"],["crew-5","2026-09-25","8592","FNC",1,"Jose"],["crew-5","2026-09-28","8584","OTHER",1,"Jose"],["crew-5","2026-10-01","8584","OTHER",1,"Jose"],["crew-5","2026-10-02","8584","FNC",1,"Jose"],
  ["crew-6","2026-09-10","8509","FRM",2,"Edgar"],["crew-6","2026-09-14","8074","PLM",1,"Edgar"],["crew-6","2026-09-15","24223","OTHER",1,"Bob"],["crew-6","2026-09-16","8509","FRM",1,"Edgar"],
  ["crew-7","2026-09-07","8074","PNT",2,"Edgar"],["crew-7","2026-09-09","8509","PNT",1,"Edgar"],["crew-7","2026-09-10","7826","PNT",4,"Edgar"],["crew-7","2026-09-16","8074","DRY",3,"Edgar"],["crew-7","2026-09-21","7451","PNT",1,"Edgar"],["crew-7","2026-09-22","8509","PNT",2,"Edgar"],["crew-7","2026-09-24","8074","PNT",3,"Edgar"],["crew-7","2026-09-29","7826","PNT",2,"Edgar"],
  ["crew-8","2026-09-07","8074","PNT",2,"Edgar"],["crew-8","2026-09-09","8466","FNC",1,"Jose"],["crew-8","2026-09-10","8509","FRM",2,"Edgar"],["crew-8","2026-09-14","7826","PLM",5,"Edgar"],["crew-8","2026-09-21","8592","DMO",2,"Jose"],["crew-8","2026-09-23","8592","FRM",1,"Jose"],["crew-8","2026-09-24","7826","PLM",3,"Edgar"],["crew-8","2026-09-29","7826","APR",2,"Edgar"],["crew-8","2026-10-01","8074","DRY",2,"Edgar"],
  ["crew-10","2026-09-07","8592","STUCCO",1,"Jose"],["crew-10","2026-09-08","8592","FNC",1,"Jose"],["crew-10","2026-09-09","8529","OTHER",1,"Joe"],["crew-10","2026-09-10","8466","CON",1,"Jose"],["crew-10","2026-09-11","8535","STUCCO",1,"Jose"],["crew-10","2026-09-14","7826","PLM",1,"Edgar"],["crew-10","2026-09-15","8074","DRY",1,"Edgar"],["crew-10","2026-09-16","8592","DMO",1,"Jose"],["crew-10","2026-09-17","8592","FRM",2,"Jose"],["crew-10","2026-09-21","7826","PLM",3,"Edgar"],["crew-10","2026-09-24","8584","DRY",1,"Jose"],["crew-10","2026-09-25","8584","FRM",1,"Jose"],["crew-10","2026-09-28","8584","PNT",1,"Jose"],["crew-10","2026-09-29","8581","PNT",2,"Jose"],["crew-10","2026-10-01","8395","OTHER",2,"Jose"],
  ["crew-11","2026-09-07","8074","PNT",2,"Edgar"],["crew-11","2026-09-09","8509","PNT",1,"Edgar"],["crew-11","2026-09-10","7826","PNT",4,"Edgar"],["crew-11","2026-09-16","8074","DRY",3,"Edgar"],["crew-11","2026-09-21","8074","DRY",3,"Edgar"],["crew-11","2026-09-24","8074","PNT",3,"Edgar"],["crew-11","2026-09-29","7826","PNT",2,"Edgar"],
  ["crew-12","2026-09-09","7826","FNC",3,"Edgar"],["crew-12","2026-09-14","24070","OTHER",1,"Bob"],["crew-12","2026-09-17","7826","FNC",2,"Edgar"],
  ["crew-15","2026-09-10","26038","OTHER",2,"Bob"],["crew-16","2026-09-10","26038","OTHER",2,"Bob"],
  ["crew-17","2026-09-09","8297","OTHER",1,"Joe"],["crew-17","2026-09-10","9534","OTHER",1,"Tina"],["crew-17","2026-09-11","8577","PNT",1,"Sergio"],["crew-17","2026-09-14","8532","OTHER",1,"Sergio"],["crew-17","2026-09-15","8450","OTHER",4,"Sergio"],["crew-17","2026-09-21","8450","OTHER",5,"Sergio"],
];

function errorResponse(error: unknown) { return Response.json({ error: error instanceof Error ? error.message : "Unexpected board error" }, { status: 500 }); }

async function ensureStarterData() {
  const db = await getDb();
  const existing = await db.select({ id: crews.id }).from(crews).limit(1);
  if (existing.length === 0) await db.insert(crews).values(starterCrews).onConflictDoNothing();
  await db.insert(jobs).values(starterDirectory.map(([jobNumber, customerName, address]) => ({ id: `starter-job-${jobNumber}`, jobNumber, customerName, address }))).onConflictDoNothing();
}

async function ensureWhiteboardImport() {
  const d1 = await getD1();
  const marker = await d1.prepare("SELECT value FROM schedule_meta WHERE key = ?").bind("whiteboard_schedule_v1").first();
  if (marker) return;
  const uniqueJobNumbers = [...new Set(whiteboardRows.map((row) => row[2]))];
  await d1.batch([
    ...starterIds.map((id) => d1.prepare("DELETE FROM schedule_assignments WHERE id = ?").bind(id)),
    ...uniqueJobNumbers.map((jobNumber) => d1.prepare("INSERT OR IGNORE INTO schedule_jobs (id, job_number, customer_name, address) VALUES (?, ?, '', '')").bind(`photo-job-${jobNumber}`, jobNumber)),
    ...whiteboardRows.map(([crewId,startDate,jobNumber,trade,duration,scheduler], index) => d1.prepare("INSERT OR IGNORE INTO schedule_assignments (id, job_number, customer, trade, crew_id, start_date, duration, scheduler, color, notes) VALUES (?, ?, '', ?, ?, ?, ?, ?, ?, ?)").bind(`whiteboard-${index + 1}`, jobNumber, trade, crewId, startDate, duration, scheduler, trade, "Imported from September 2026 physical schedule board")),
    d1.prepare("INSERT OR REPLACE INTO schedule_meta (key, value) VALUES (?, ?)").bind("whiteboard_schedule_v1", new Date().toISOString()),
  ]);
}

export async function GET() {
  try {
    const access = await requireAppUser();
    if (access.error) return access.error;
    await ensureStarterData();
    await ensureWhiteboardImport();
    const db = await getDb();
    const [crewRows, assignmentRows, jobRows, projectRows, allowedIds] = await Promise.all([
      db.select().from(crews).orderBy(asc(crews.sortOrder), asc(crews.name)),
      db.select().from(assignments).orderBy(asc(assignments.startDate), asc(assignments.jobNumber)),
      db.select().from(jobs).orderBy(asc(jobs.jobNumber)),
      db.select({ id: projects.id, jobNumber: projects.jobNumber, customerName: projects.name, address: projects.address }).from(projects),
      accessibleProjectIds(access),
    ]);
    const visibleProjects = projectRows.filter((project) => project.jobNumber && (!allowedIds || allowedIds.has(project.id)));
    const merged = new Map(jobRows.map((job) => [job.jobNumber.trim().toLowerCase(), { ...job, source: "board" as const }]));
    for (const project of visibleProjects) merged.set(project.jobNumber.trim().toLowerCase(), { ...project, source: "rpm" as const, projectId: project.id });
    return Response.json({ crews: crewRows, assignments: assignmentRows, jobs: [...merged.values()].sort((a, b) => a.jobNumber.localeCompare(b.jobNumber, undefined, { numeric: true })) });
  } catch (error) { return errorResponse(error); }
}

export async function POST(request: Request) {
  try {
    const access = await requireAppUser();
    if (access.error) return access.error;
    const body = await request.json() as Record<string, unknown>;
    const db = await getDb();
    if (body.kind === "crew") {
      const name = String(body.name ?? "").trim();
      if (!name) return Response.json({ error: "Crew name is required." }, { status: 400 });
      const [{ maxSort }] = await db.select({ maxSort: max(crews.sortOrder) }).from(crews);
      const [crew] = await db.insert(crews).values({ id: crypto.randomUUID(), name, trade: "Field crew", sortOrder: Number(maxSort ?? -1) + 1 }).returning();
      return Response.json({ crew }, { status: 201 });
    }
    if (body.kind === "directory-job") {
      const jobNumber = String(body.jobNumber ?? "").trim();
      if (!jobNumber) return Response.json({ error: "Job number is required." }, { status: 400 });
      const [job] = await db.insert(jobs).values({ id: crypto.randomUUID(), jobNumber, customerName: String(body.customerName ?? "").trim(), address: String(body.address ?? "").trim() }).returning();
      return Response.json({ job }, { status: 201 });
    }
    if (body.kind === "assignment") {
      const jobNumber = String(body.jobNumber ?? "").trim();
      if (!jobNumber) return Response.json({ error: "Job number is required." }, { status: 400 });
      await db.insert(jobs).values({ id: crypto.randomUUID(), jobNumber, customerName: String(body.customer ?? "").trim(), address: "" }).onConflictDoNothing();
      const [directoryJob] = await db.select().from(jobs).where(eq(jobs.jobNumber, jobNumber)).limit(1);
      const [assignment] = await db.insert(assignments).values({ id: crypto.randomUUID(), jobNumber, customer: String(body.customer ?? "").trim(), trade: String(body.trade ?? "OTHER"), crewId: body.crewId ? String(body.crewId) : null, startDate: body.startDate ? String(body.startDate) : null, duration: Math.min(10, Math.max(1, Number(body.duration ?? 1))), scheduler: String(body.scheduler ?? "Jake"), color: String(body.trade ?? "OTHER"), notes: String(body.notes ?? "") }).returning();
      return Response.json({ assignment, job: directoryJob }, { status: 201 });
    }
    return Response.json({ error: "Unknown board item." }, { status: 400 });
  } catch (error) {
    if (error instanceof Error && error.message.includes("UNIQUE")) return Response.json({ error: "That job number already exists." }, { status: 409 });
    return errorResponse(error);
  }
}

export async function PATCH(request: Request) {
  try {
    const access = await requireAppUser();
    if (access.error) return access.error;
    const body = await request.json() as Record<string, unknown>;
    const db = await getDb();
    if (body.kind === "crew-order") {
      const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
      if (!ids.length) return Response.json({ error: "Crew order is required." }, { status: 400 });
      const d1 = await getD1();
      await d1.batch(ids.map((id, index) => d1.prepare("UPDATE schedule_crews SET sort_order = ? WHERE id = ?").bind(index, id)));
      return Response.json({ reordered: true });
    }
    if (body.kind === "directory-job" && body.id) {
      const [job] = await db.update(jobs).set({ customerName: String(body.customerName ?? "").trim(), address: String(body.address ?? "").trim() }).where(eq(jobs.id, String(body.id))).returning();
      if (!job) return Response.json({ error: "Job was not found." }, { status: 404 });
      return Response.json({ job });
    }
    if (body.kind !== "assignment" || !body.id) return Response.json({ error: "A valid assignment is required." }, { status: 400 });
    const values: Partial<typeof assignments.$inferInsert> = {};
    if ("jobNumber" in body) values.jobNumber = String(body.jobNumber ?? "").trim();
    if ("customer" in body) values.customer = String(body.customer ?? "").trim();
    if ("trade" in body) values.trade = String(body.trade ?? "OTHER");
    if ("crewId" in body) values.crewId = body.crewId ? String(body.crewId) : null;
    if ("startDate" in body) values.startDate = body.startDate ? String(body.startDate) : null;
    if ("duration" in body) values.duration = Math.min(10, Math.max(1, Number(body.duration ?? 1)));
    if ("scheduler" in body) values.scheduler = String(body.scheduler ?? "Jake");
    if ("color" in body) values.color = String(body.color ?? "OTHER");
    if ("notes" in body) values.notes = String(body.notes ?? "");
    const [assignment] = await db.update(assignments).set(values).where(eq(assignments.id, String(body.id))).returning();
    if (!assignment) return Response.json({ error: "Job was not found." }, { status: 404 });
    return Response.json({ assignment });
  } catch (error) { return errorResponse(error); }
}

export async function DELETE(request: Request) {
  try {
    const access = await requireAppUser();
    if (access.error) return access.error;
    const url = new URL(request.url);
    const id = url.searchParams.get("id");
    const kind = url.searchParams.get("kind");
    if (!id) return Response.json({ error: "Job id is required." }, { status: 400 });
    const db = await getDb();
    if (kind === "directory-job") await db.delete(jobs).where(eq(jobs.id, id));
    else await db.delete(assignments).where(eq(assignments.id, id));
    return Response.json({ deleted: true });
  } catch (error) { return errorResponse(error); }
}
