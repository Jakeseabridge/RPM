import { asc } from "drizzle-orm";

import { getD1, getDb } from "../../../db/index.ts";
import { scheduleCrews as crews } from "../../../db/schema.ts";
import { requireAppUser } from "../../../lib/server-auth.ts";

type ScannedAssignment = {
  crewName: string;
  startDate: string;
  jobNumber: string;
  trade: string;
  duration: number;
  scheduler: string;
  confidence: number;
  notes: string;
  enabled?: boolean;
};

const schedulers = ["Bob", "Joe", "Sergio", "Jake", "Alice", "Edgar", "Jose", "Tina"];
const schedulerLegend = "Bob=red, Joe=black, Sergio=dark green, Jake=blue, Alice=pink, Edgar=orange, Jose=maroon, Tina=light green";

const scanSchema = {
  type: "object",
  properties: {
    dateRangeStart: { type: "string", description: "Earliest detected date in YYYY-MM-DD format, or an empty string." },
    dateRangeEnd: { type: "string", description: "Latest detected date in YYYY-MM-DD format, or an empty string." },
    assignments: {
      type: "array",
      items: {
        type: "object",
        properties: {
          crewName: { type: "string" },
          startDate: { type: "string", description: "YYYY-MM-DD" },
          jobNumber: { type: "string", description: "Numeric job number only." },
          trade: { type: "string", description: "Short trade code such as PNT, DRY, FRM, FNC, PLM, DMO, CLN, LAB, CON, STUCCO, or OTHER." },
          duration: { type: "integer", description: "Number of consecutive business days in this block." },
          scheduler: { type: "string", enum: schedulers },
          confidence: { type: "number", description: "Confidence from 0 to 1." },
          notes: { type: "string", description: "Short uncertainty note, or empty string." },
        },
        required: ["crewName", "startDate", "jobNumber", "trade", "duration", "scheduler", "confidence", "notes"],
        additionalProperties: false,
      },
    },
    warnings: { type: "array", items: { type: "string" } },
  },
  required: ["dateRangeStart", "dateRangeEnd", "assignments", "warnings"],
  additionalProperties: false,
};

function jsonError(message: string, status = 500) {
  return Response.json({ error: message }, { status });
}

function imageToDataUrl(bytes: ArrayBuffer, type: string) {
  const data = new Uint8Array(bytes);
  let binary = "";
  for (let offset = 0; offset < data.length; offset += 0x8000) {
    binary += String.fromCharCode(...data.subarray(offset, offset + 0x8000));
  }
  return `data:${type};base64,${btoa(binary)}`;
}

function extractOutputText(payload: Record<string, unknown>) {
  const output = Array.isArray(payload.output) ? payload.output : [];
  for (const item of output) {
    if (!item || typeof item !== "object") continue;
    const content = Array.isArray((item as { content?: unknown[] }).content) ? (item as { content: unknown[] }).content : [];
    for (const part of content) {
      if (part && typeof part === "object" && (part as { type?: string }).type === "output_text") return String((part as { text?: string }).text ?? "");
    }
  }
  return "";
}

async function analyzePhoto(request: Request) {
  const { env } = await import("cloudflare:workers");
  const apiKey = (env as unknown as { OPENAI_API_KEY?: string }).OPENAI_API_KEY;
  if (!apiKey) return jsonError("AI photo reading is not connected yet. An administrator needs to add the OpenAI connection.", 503);

  const form = await request.formData();
  const image = form.get("image");
  if (!(image instanceof File)) return jsonError("Choose a board photo to analyze.", 400);
  if (!new Set(["image/jpeg", "image/png", "image/webp"]).has(image.type)) return jsonError("Use a JPG, PNG, or WebP image.", 400);
  if (image.size > 10 * 1024 * 1024) return jsonError("The photo must be 10 MB or smaller.", 400);

  const db = await getDb();
  const crewRows = await db.select().from(crews).orderBy(asc(crews.sortOrder));
  const dataUrl = imageToDataUrl(await image.arrayBuffer(), image.type);
  const today = new Date().toISOString().slice(0, 10);
  const prompt = [
    "Read this Rhino Restores physical construction schedule board.",
    `Today's date is ${today}. Crew rows are: ${crewRows.map((crew) => crew.name).join(", ")}.`,
    `Ink-color scheduler legend: ${schedulerLegend}.`,
    "Identify date columns and numeric job numbers. Ignore arrows, OFF, vacation, BL, HCI, SHOP, and other non-job markings.",
    "A trade abbreviation written beneath a job number belongs to that job. Infer scheduler from ink color using the legend.",
    "Combine identical job/trade/scheduler entries for the same crew on consecutive business days into one block with duration.",
    "Never invent an unreadable number. Omit uncertain nonnumeric marks. Add a warning when a date, name, number, trade, or color is ambiguous.",
  ].join("\n");

  const response = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "gpt-4o",
      store: false,
      input: [{ role: "user", content: [{ type: "input_text", text: prompt }, { type: "input_image", image_url: dataUrl, detail: "high" }] }],
      text: { format: { type: "json_schema", name: "schedule_board_scan", strict: true, schema: scanSchema } },
      max_output_tokens: 6000,
    }),
  });
  const payload = await response.json() as Record<string, unknown>;
  if (!response.ok) {
    const apiError = payload.error && typeof payload.error === "object" ? String((payload.error as { message?: string }).message ?? "") : "";
    return jsonError(apiError || "The board photo could not be analyzed.", response.status);
  }
  const text = extractOutputText(payload);
  if (!text) return jsonError("The scan completed without readable schedule data.", 422);
  try {
    const result = JSON.parse(text) as { assignments: ScannedAssignment[]; warnings: string[]; dateRangeStart: string; dateRangeEnd: string };
    return Response.json({ ...result, assignments: result.assignments.map((row, index) => ({ ...row, id: `scan-${index + 1}`, enabled: row.confidence >= 0.55 })) });
  } catch {
    return jsonError("The detected schedule could not be prepared for review.", 422);
  }
}

async function applyImport(request: Request) {
  const d1 = await getD1();
  const body = await request.json() as { assignments?: ScannedAssignment[]; replaceRange?: boolean; dateRangeStart?: string; dateRangeEnd?: string };
  const incoming = Array.isArray(body.assignments) ? body.assignments.filter((row) => row.enabled !== false) : [];
  if (!incoming.length) return jsonError("Select at least one detected schedule item.", 400);
  const db = await getDb();
  const crewRows = await db.select().from(crews);
  const crewMap = new Map(crewRows.map((crew) => [crew.name.trim().toLowerCase(), crew.id]));
  const valid = incoming.filter((row) => crewMap.has(String(row.crewName).trim().toLowerCase()) && /^\d+$/.test(String(row.jobNumber).trim()) && /^\d{4}-\d{2}-\d{2}$/.test(String(row.startDate)));
  if (!valid.length) return jsonError("None of the selected rows had a matching crew, date, and job number.", 400);

  const statements = [];
  if (body.replaceRange && /^\d{4}-\d{2}-\d{2}$/.test(body.dateRangeStart ?? "") && /^\d{4}-\d{2}-\d{2}$/.test(body.dateRangeEnd ?? "")) {
    statements.push(d1.prepare("DELETE FROM schedule_assignments WHERE start_date BETWEEN ? AND ?").bind(body.dateRangeStart, body.dateRangeEnd));
  }
  for (const row of valid) {
    const jobNumber = String(row.jobNumber).trim();
    const crewId = crewMap.get(String(row.crewName).trim().toLowerCase())!;
    const trade = String(row.trade || "OTHER").trim().toUpperCase().slice(0, 20);
    const scheduler = schedulers.includes(row.scheduler) ? row.scheduler : "Joe";
    const duration = Math.min(10, Math.max(1, Number(row.duration) || 1));
    statements.push(d1.prepare("INSERT OR IGNORE INTO schedule_jobs (id, job_number, customer_name, address) VALUES (?, ?, '', '')").bind(crypto.randomUUID(), jobNumber));
    statements.push(d1.prepare("INSERT INTO schedule_assignments (id, job_number, customer, trade, crew_id, start_date, duration, scheduler, color, notes) SELECT ?, ?, '', ?, ?, ?, ?, ?, ?, ? WHERE NOT EXISTS (SELECT 1 FROM schedule_assignments WHERE job_number = ? AND crew_id = ? AND start_date = ? AND trade = ?)").bind(crypto.randomUUID(), jobNumber, trade, crewId, row.startDate, duration, scheduler, trade, `Imported from board photo${row.notes ? ` — ${row.notes}` : ""}`, jobNumber, crewId, row.startDate, trade));
  }
  await d1.batch(statements);
  return Response.json({ imported: valid.length, skipped: incoming.length - valid.length });
}

export async function POST(request: Request) {
  try {
    const access = await requireAppUser();
    if (access.error) return access.error;
    return request.headers.get("content-type")?.includes("multipart/form-data") ? await analyzePhoto(request) : await applyImport(request);
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "The board photo could not be processed.");
  }
}
