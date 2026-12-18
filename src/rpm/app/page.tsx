"use client";

import { useCallback, useEffect, useState } from "react";
import {
  SUPERINTENDENTS,
  superintendentIdForDisplayName,
  superintendentName,
} from "../lib/superintendents";
import {
  PROJECT_MANAGERS,
  projectManagerIdForDisplayName,
  projectManagerName,
} from "../lib/project-managers";
import Statistics from "./statistics";
import DesignStudio from "./design-studio";
import ProjectCosts, { type ProjectCost } from "./project-costs";
import CostAwareProjectBudget from "./project-budget";
import ProjectMaterials from "./project-materials";
import ProjectBilling from "./project-billing";
import ProjectPortals from "./project-portals";
import CurrentJobs from "./current-jobs";
import AgingRevenue from "./ar-aging";
import UserManagement from "./user-management";
import { classifyTrade } from "../lib/trades";
import { DESIGN_STUDIO_ENABLED } from "../lib/design-studio-feature";
import ScheduleBoard from "./schedule-board";

type Screen =
  | "login"
  | "dashboard"
  | "my-projects"
  | "statistics"
  | "schedule-board"
  | "design-studio"
  | "ar"
  | "users"
  | "import"
  | "superintendent"
  | "lookahead"
  | "mitigation"
  | "tool-checkout"
  | "project"
  | "daily";
type ProjectTab =
  | "milestones"
  | "scope"
  | "materials"
  | "schedule"
  | "budget"
  | "costs"
  | "billing"
  | "changeorders"
  | "reports"
  | "portals"
  | "documents";
type HankTarget = {
  screen: Exclude<Screen, "login" | "users" | "import" | "superintendent">;
  projectId?: string;
  tab?: ProjectTab;
};
type HankSource = HankTarget & {
  recordId: string;
  label: string;
  detail: string;
};

type HankReference = {
  id: string;
  label: string;
  detail: string;
  url: string;
};
type ApiUser = { email: string; displayName: string; role: string };
type ApiTask = {
  id: string;
  sourceDocumentId?: string;
  sourceType?: string;
  sourceLineItem?: number;
  room: string;
  trade: string;
  description: string;
  quantity?: number | null;
  unit?: string;
  unitPrice?: number;
  tax?: number;
  overheadProfit?: number;
  budget: number;
  depreciation?: number;
  actualCashValue?: number;
  status: string;
  priority: string;
  assignedTo: string;
  plannedStart: string;
  plannedFinish: string;
};
type ApiProject = {
  id: string;
  jobNumber: string;
  claimNumber: string;
  carrier: string;
  name: string;
  address: string;
  lossType: string;
  status: string;
  replacementCost: number;
  actualCashValue: number;
  superintendentId: string;
  projectManagers: string;
  currentJobId: string;
  targetStart: string;
  importedAt: string;
};
function projectManagerIds(project?: ApiProject) {
  try {
    return JSON.parse(project?.projectManagers || "[]") as string[];
  } catch {
    return [];
  }
}
type ImportItem = {
  sourceLineItem: number;
  room: string;
  category: string;
  trade: string;
  description: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  tax: number;
  overheadProfit: number;
  total: number;
  depreciation: number;
  actualCashValue: number;
};
type EstimateMeasurements = Record<string, number>;
type Reconciliation = {
  scopeValue: number;
  replacementCost: number;
  additionalCharges: number;
  difference: number;
  status: "matched" | "review";
};
type ApiDocument = {
  id: string;
  projectId: string;
  category: string;
  title: string;
  fileName: string;
  contentType: string;
  size: number;
  uploadedBy: string;
  uploadedAt: string;
  scopeImported?: boolean;
};
type DailyReportPhoto = {
  id: string;
  reportId: string;
  projectId: string;
  fileName: string;
  contentType: string;
  size: number;
  uploadedAt: string;
};
type ApiDailyReport = {
  id: string;
  projectId: string;
  reportDate: string;
  weather: string;
  temperature: string;
  crewCount: number;
  workPerformed: string;
  deliveries: string;
  issues: string;
  safetyClear: boolean;
  submittedBy: string;
  submittedAt: string;
  photos: DailyReportPhoto[];
};
type ApiMilestone = {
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

const navItems: { id: Screen; label: string; icon: string }[] = [
  { id: "dashboard", label: "Company dashboard", icon: "▦" },
  { id: "my-projects", label: "My Projects", icon: "◆" },
  { id: "statistics", label: "Statistics & reports", icon: "◫" },
  { id: "schedule-board", label: "Schedule Board", icon: "▥" },
  { id: "design-studio", label: "Design Studio", icon: "✦" },
  { id: "ar", label: "AR · Aging Revenue", icon: "$" },
  { id: "users", label: "Users & access", icon: "◉" },
  { id: "import", label: "Add project", icon: "＋" },
  { id: "superintendent", label: "Today", icon: "⌁" },
  { id: "lookahead", label: "3-week look-ahead", icon: "▤" },
  { id: "mitigation", label: "Mitigation", icon: "◧" },
  { id: "tool-checkout", label: "Tool Check Out", icon: "⌑" },
  { id: "project", label: "Current project", icon: "◇" },
  { id: "daily", label: "Daily report", icon: "✎" },
].filter((item) => DESIGN_STUDIO_ENABLED || item.id !== "design-studio");

const importedTradeMap: Record<string, string> = {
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

function money(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value || 0);
}
function projectDisplayName(project?: Pick<ApiProject, "name" | "jobNumber">) {
  return project
    ? `${project.jobNumber ? `${project.jobNumber} · ` : ""}${project.name}`
    : "Choose a project";
}
function allocateTradeAmounts(
  groups: Array<{ trade: string; rcv: number }>,
  total: number,
) {
  const result = new Map<string, number>();
  const ordered = [...groups].sort((a, b) => a.trade.localeCompare(b.trade));
  const cents = Math.max(0, Math.round(total * 100));
  const allZero = ordered.every((item) => item.rcv === 0);
  const weight = allZero
    ? ordered.length
    : ordered.reduce((sum, group) => sum + Math.max(0, group.rcv), 0);
  let used = 0;
  ordered.forEach((group, index) => {
    const groupWeight = allZero ? 1 : Math.max(0, group.rcv);
    const amount =
      index === ordered.length - 1
        ? cents - used
        : Math.min(cents - used, Math.round((cents * groupWeight) / weight));
    used += amount;
    result.set(group.trade, amount / 100);
  });
  return result;
}
function shortDate(value: string) {
  return value
    ? new Date(value + "T12:00:00").toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })
    : "Not set";
}
function fileSize(value: number) {
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`;
  return `${(value / 1024 / 1024).toFixed(1)} MB`;
}
function numberValue(value?: string) {
  return Number((value || "0").replace(/[$,()]/g, "")) || 0;
}
function inferTrade(description: string) {
  const value = description.toLowerCase();
  if (/water extraction|mitigation|dehumid|air mover/.test(value))
    return "Mitigation";
  if (/concrete|slab|asphalt|masonry/.test(value)) return "Concrete & Masonry";
  if (
    /frame|stud|lumber|sheathing|osb|joist|rafter|fir|larch|\d+"\s*x\s*\d+"/.test(
      value,
    )
  )
    return "Framing";
  if (/demol|remove|tear out|haul/.test(value)) return "Demolition";
  if (/roof|shingle/.test(value)) return "Roofing";
  if (/electric|outlet|receptacle|breaker|wiring/.test(value))
    return "Electrical";
  if (/hvac|furnace|duct|air condition/.test(value)) return "HVAC";
  if (/insulat/.test(value)) return "Insulation";
  if (/drywall|gypsum/.test(value)) return "Drywall";
  if (/paint|seal|prime/.test(value)) return "Painting";
  if (/floor|carpet|vinyl|laminate|tile/.test(value)) return "Flooring";
  if (/plumb|toilet|faucet|sink/.test(value)) return "Plumbing";
  if (/countertop/.test(value)) return "Countertops";
  if (/cabinet/.test(value)) return "Cabinetry";
  if (/door|window/.test(value)) return "Doors & Windows";
  if (/clean|final clean/.test(value)) return "Cleaning";
  return "General";
}

function parseCsv(text: string): ImportItem[] {
  const rows = text
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) =>
      line
        .split(/,(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)/)
        .map((cell) => cell.trim().replace(/^\"|\"$/g, "")),
    );
  if (rows.length < 2) return [];
  const headers = rows[0].map((value) =>
    value.toLowerCase().replace(/[^a-z0-9]/g, ""),
  );
  const column = (...names: string[]) =>
    headers.findIndex((header) => names.includes(header));
  const indexes = {
    line: column("line", "lineitem", "item"),
    room: column("room", "area"),
    category: column("cat", "category"),
    trade: column("trade"),
    description: column("description", "desc"),
    quantity: column("qty", "quantity"),
    unit: column("unit"),
    total: column("total", "rcv", "replacementcost"),
  };
  return rows
    .slice(1)
    .map((row, index) => {
      const description =
        row[indexes.description] || "Imported Xactimate line item";
      const total = numberValue(row[indexes.total]);
      const category = row[indexes.category] || "GEN";
      return {
        sourceLineItem: Number(row[indexes.line]) || index + 1,
        room: row[indexes.room] || "Imported scope",
        category,
        trade: classifyTrade(category, row[indexes.trade], description),
        description,
        quantity: numberValue(row[indexes.quantity]),
        unit: row[indexes.unit] || "",
        unitPrice: 0,
        tax: 0,
        overheadProfit: 0,
        total,
        depreciation: 0,
        actualCashValue: total,
      };
    })
    .filter((item) => item.description);
}

async function parseXactimatePdf(file: File) {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).href;
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
  }).promise;
  const pages: string[][] = [];
  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const positioned = (
      content.items as Array<{
        str?: string;
        transform?: number[];
        width?: number;
      }>
    )
      .filter((item) => item.str?.trim() && item.transform)
      .map((item) => ({
        text: item.str!.trim(),
        x: item.transform![4],
        y: item.transform![5],
        width: item.width || 0,
      }));
    const rows: Array<{ y: number; items: typeof positioned }> = [];
    for (const item of positioned) {
      let row = rows.find((candidate) => Math.abs(candidate.y - item.y) <= 2);
      if (!row) {
        row = { y: item.y, items: [] };
        rows.push(row);
      }
      row.items.push(item);
    }
    const lines = rows
      .sort((a, b) => b.y - a.y)
      .map((row) =>
        row.items
          .sort((a, b) => a.x - b.x)
          .map((item) => item.text)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim(),
      )
      .filter(Boolean);
    pages.push(lines);
  }
  const allText = pages.flat().join(" ").replace(/\s+/g, " ");
  if (allText.length < 300)
    throw new Error("This PDF does not contain searchable estimate text.");
  const insured = allText
    .match(/Insured:\s*(.+?)\s+(?:Home:|Property:)/i)?.[1]
    ?.trim();
  const property = allText
    .match(/Property:\s*(.+?)\s+(?:E-mail:|Home:|Estimator:)/i)?.[1]
    ?.trim();
  const lossType = allText
    .match(/Type of Loss:\s*([A-Z][A-Z -]+?)(?:\s+Coverage|\s+Date)/i)?.[1]
    ?.trim();
  const claimNumber =
    allText
      .match(
        /(?:Claim(?:\s*(?:Number|No\.?|#))?|File(?:\s*(?:Number|No\.?|#)))\s*:?\s*([A-Z0-9][A-Z0-9./-]{3,})/i,
      )?.[1]
      ?.trim() || "";
  const carrier =
    allText
      .match(
        /(?:Insurance Company|Carrier|Insurer)\s*:?\s*(.+?)(?=\s+(?:Policy|Claim|Adjuster|Estimator|Date of Loss|Type of Loss)\s*:|$)/i,
      )?.[1]
      ?.trim()
      .slice(0, 120) || "";
  const recap = allText.match(
    /O&P Items Subtotal\s+([\d,]+\.\d{2}).+?Total\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})/i,
  );
  const summaryRcv = numberValue(
    allText.match(/Replacement Cost Value\s+\$?([\d,]+\.\d{2})/i)?.[1],
  );
  const summaryAcv = numberValue(
    allText.match(/(?:Net Claim|Actual Cash Value)\s+\$?([\d,]+\.\d{2})/i)?.[1],
  );
  const measurement = (label: string, unit: string) =>
    numberValue(
      allText.match(
        new RegExp(
          `([\\d,]+\\.\\d{2})\\s+${unit ? `${unit}\\s+` : ""}${label}`,
          "i",
        ),
      )?.[1],
    );
  const measurements: EstimateMeasurements = {
    wallsSf: measurement("Walls", "SF"),
    ceilingSf: measurement("Ceiling", "SF"),
    wallsAndCeilingSf: measurement("Walls (?:and|&) Ceiling", "SF"),
    floorSf: measurement("Floor", "SF"),
    flooringSy: measurement("Flooring", "SY"),
    floorPerimeterLf: measurement("Floor Perimeter", "LF"),
    ceilingPerimeterLf: measurement("Ceil\\. Perimeter", "LF"),
    interiorWallSf: measurement("Interior Wall Area", ""),
    exteriorWallSf: measurement("Exterior Wall Area", ""),
    exteriorPerimeterLf: measurement("Exterior Perimeter of Walls", ""),
    roofSurfaceSf: measurement("Surface Area", ""),
    roofSquares: measurement("Number of Squares", ""),
  };
  for (const key of Object.keys(measurements))
    if (!measurements[key]) delete measurements[key];
  const items: ImportItem[] = [];
  for (const lines of pages) {
    const pageText = lines.join(" ");
    const rawRoom =
      pageText.match(/CONTINUED\s*-\s*([A-Za-z0-9 &'-]+)/i)?.[1] ||
      pageText.match(/Totals?:\s*([A-Za-z0-9 &'-]+)/i)?.[1] ||
      "Imported scope";
    const room =
      rawRoom
        .replace(
          /\s+(?:CAT|SEL|ACT|DESCRIPTION|CALC|QTY|REMOVE|REPLACE|TAX|O&P)\b.*$/i,
          "",
        )
        .replace(/\s+[\d,]+$/, "")
        .trim() || "Imported scope";
    for (let index = 0; index < lines.length; index++) {
      const match = lines[index].match(
        /^\s*(\d+)\.\s+([A-Z]{2,4})\s+\S+\s+(?:[+&-]\s*)?(.+?)\s*$/,
      );
      if (match) {
        let total = 0,
          quantity = 0,
          unit = "";
        for (
          let next = index + 1;
          next < Math.min(lines.length, index + 4);
          next++
        ) {
          const values = lines[next].match(/[\d,]+\.\d{2}/g);
          if (values?.length) total = numberValue(values.at(-1));
          const qty = lines[next].match(
            /([\d,.]+)\s+(EA|SF|LF|SY|HR|DA|MO|CY|CF|SQ|BX|BG|GL)\b/i,
          );
          if (qty) {
            quantity = numberValue(qty[1]);
            unit = qty[2].toUpperCase();
          }
          if (total) break;
        }
        const category = match[2];
        const description = match[3].replace(/^[-+&]\s*/, "").trim();
        items.push({
          sourceLineItem: Number(match[1]),
          room,
          category,
          trade: classifyTrade(category, "", description),
          description,
          quantity,
          unit,
          unitPrice: 0,
          tax: 0,
          overheadProfit: 0,
          total,
          depreciation: 0,
          actualCashValue: total,
        });
        continue;
      }
      const summary = lines[index].match(
        /^\s*(\d+)\.\s+(.+?)\s+([\d,]+\.\d{2})\s+(EA|SF|LF|SY|HR|DA|MO|CY|CF|SQ|BX|BG|GL)\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+([\d,]+\.\d{2})\s+\(?([\d,]+\.\d{2})\)?\s+([\d,]+\.\d{2})\s*$/i,
      );
      if (!summary) {
        const lead = lines[index].match(/^\s*(\d+)\.\s+(.+?)\s*$/);
        if (!lead) continue;
        const combined = lines
          .slice(index, Math.min(lines.length, index + 4))
          .join(" ");
        const quantityMatch = combined.match(
          /([\d,.]+)\s+(EA|SF|LF|SY|HR|DA|MO|CY|CF|SQ|BX|BG|GL)\b/i,
        );
        if (!quantityMatch) continue;
        const afterQuantity = combined.slice(
          (quantityMatch.index || 0) + quantityMatch[0].length,
        );
        const values = (afterQuantity.match(/\(?[\d,]+\.\d{2}\)?/g) || []).map(
          numberValue,
        );
        if (values.length < 2) continue;
        const description = lead[2]
          .replace(
            new RegExp(
              `${quantityMatch[1].replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s+${quantityMatch[2]}.*$`,
              `i`,
            ),
            "",
          )
          .trim();
        const total =
          values.length >= 4 ? values.at(-3) || 0 : values.at(-1) || 0;
        items.push({
          sourceLineItem: Number(lead[1]),
          room,
          category: "GEN",
          trade: classifyTrade("GEN", "", description),
          description,
          quantity: numberValue(quantityMatch[1]),
          unit: quantityMatch[2].toUpperCase(),
          unitPrice: values[0] || 0,
          tax: values.length >= 5 ? values[1] || 0 : 0,
          overheadProfit: values.length >= 6 ? values[2] || 0 : 0,
          total,
          depreciation: values.length >= 3 ? values.at(-2) || 0 : 0,
          actualCashValue: values.at(-1) || total,
        });
        continue;
      }
      let description = summary[2].trim();
      for (
        let next = index + 1;
        next < Math.min(lines.length, index + 3);
        next++
      ) {
        const continuation = lines[next].trim();
        if (
          /^\d+\.\s|^(?:Total:|Line Item Totals:|Additional Charges)/i.test(
            continuation,
          )
        )
          break;
        if (
          continuation &&
          !/^(?:Haggerty Construction|DESCRIPTION|Page:)/i.test(continuation)
        )
          description += ` ${continuation}`;
      }
      const total = numberValue(summary[8]);
      items.push({
        sourceLineItem: Number(summary[1]),
        room,
        category: "GEN",
        trade: classifyTrade("GEN", "", description),
        description,
        quantity: numberValue(summary[3]),
        unit: summary[4].toUpperCase(),
        unitPrice: numberValue(summary[5]),
        tax: numberValue(summary[6]),
        overheadProfit: numberValue(summary[7]),
        total,
        depreciation: numberValue(summary[9]),
        actualCashValue: numberValue(summary[10]),
      });
    }
  }
  const scopeValue = items.reduce((sum, item) => sum + item.total, 0);
  const fallbackRcv = numberValue(
    allText.match(
      /(?:Grand Total|Total RCV|Replacement Cost Value)\s*[:$]?\s*\$?([\d,]+\.\d{2})/i,
    )?.[1],
  );
  const replacementCost =
    summaryRcv || fallbackRcv || (recap ? numberValue(recap[2]) : scopeValue);
  const actualCashValue =
    summaryAcv ||
    (recap
      ? numberValue(recap[4])
      : items.reduce((sum, item) => sum + item.actualCashValue, 0));
  const additionalCharges = numberValue(
    allText.match(/Additional Charges Total\s+\$?([\d,]+\.\d{2})/i)?.[1],
  );
  const difference = Math.round((replacementCost - scopeValue) * 100) / 100;
  const reconciliation: Reconciliation = {
    scopeValue,
    replacementCost,
    additionalCharges,
    difference,
    status: Math.abs(difference) <= 1 ? "matched" : "review",
  };
  return {
    items,
    measurements,
    reconciliation,
    meta: {
      name: insured ? `${insured.replace(/\s*&\s*/g, " & ")} Residence` : "",
      address: property || "",
      lossType: lossType || "",
      claimNumber,
      carrier,
      replacementCost,
      actualCashValue,
    },
  };
}

function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <img
      className={compact ? "brand compact" : "brand"}
      src="/rhino-restores-logo.png"
      alt="Rhino Restores"
    />
  );
}

function Login({ onEnter }: { onEnter: () => void }) {
  return (
    <main className="login-page">
      <section className="login-panel">
        <Brand />
        <div className="eyebrow">Rhino Project Management (RPM)</div>
        <h1>Let&apos;s REV up production</h1>
        <p className="login-copy">
          One place for scope, schedule, field reporting, materials, quality,
          and closeout.
        </p>
        <label className="field-label">Work email</label>
        <input
          className="text-input"
          defaultValue="jacob@haggertybuilds.com"
          aria-label="Work email"
        />
        <label className="field-label">Password</label>
        <input
          className="text-input"
          defaultValue="prototype"
          type="password"
          aria-label="Password"
        />
        <button className="primary wide" onClick={onEnter}>
          Enter RPM <span>→</span>
        </button>
        <p className="prototype-note">
          <span className="status-dot" /> Secure Rhino Restores workspace ·
          project changes save automatically
        </p>
      </section>
      <aside className="login-visual">
        <div className="visual-topline">
          <span>RPM</span>
          <span>FIELD OPERATIONS</span>
        </div>
        <div className="visual-content">
          <span className="orange-rule" />
          <p className="visual-kicker">Built for the work.</p>
          <h2>
            From first call,
            <br />
            to a clean closeout
          </h2>
          <div className="visual-features">
            <span>Scope control</span>
            <span>Field production</span>
            <span>Clean closeout</span>
          </div>
        </div>
      </aside>
    </main>
  );
}

function AccessBlocked({ message }: { message: string }) {
  return (
    <main className="access-blocked-page">
      <section className="access-blocked-card">
        <Brand />
        <div className="eyebrow">Rhino Project Management (RPM)</div>
        <h1>Dashboard access unavailable</h1>
        <p>{message}</p>
        <a className="primary wide" href="/signout-with-chatgpt?return_to=%2F">
          Sign out
        </a>
        <small>
          Contact an RPM Office Administrator if you believe this access status
          is incorrect.
        </small>
      </section>
    </main>
  );
}

function InvitationStatus({
  message,
  error = false,
}: {
  message: string;
  error?: boolean;
}) {
  return (
    <main className="access-blocked-page">
      <section className="access-blocked-card invitation-status-card">
        <Brand />
        <div className="eyebrow">Employee invitation</div>
        <h1>
          {error
            ? "Invitation could not be accepted"
            : "Activating your RPM dashboard"}
        </h1>
        <p>{message}</p>
        {error ? (
          <a
            className="primary wide"
            href="/signout-with-chatgpt?return_to=%2F"
          >
            Sign in with another account
          </a>
        ) : (
          <span className="invitation-loader" aria-label="Loading" />
        )}
      </section>
    </main>
  );
}

function RhinoAI({
  activeProjectId,
  onNavigate,
  onClose,
}: {
  activeProjectId?: string;
  onNavigate: (target: HankTarget) => void;
  onClose: () => void;
}) {
  const [messages, setMessages] = useState<
    Array<{
      id: string;
      role: "user" | "assistant";
      text: string;
      sources?: HankSource[];
      references?: HankReference[];
    }>
  >([
    {
      id: "welcome",
      role: "assistant",
      text: "Hi, I am Hank. How can I help you today?",
    },
  ]);
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const suggestions = [
    "How many jobs does Jacob Seabridge have?",
    "What AR invoices are outstanding for this customer?",
    "Show me this job's full schedule and assigned trades.",
    "Find a project by job number, customer name, or address.",
  ];
  useEffect(() => {
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [onClose]);
  const ask = async (prompt = question) => {
    const value = prompt.trim();
    if (!value || busy) return;
    const userMessage = {
      id: crypto.randomUUID(),
      role: "user" as const,
      text: value,
    };
    setMessages((current) => [...current, userMessage]);
    setQuestion("");
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/rhino-ai", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          question: value,
          activeProjectId,
          history: messages
            .filter((message) => message.id !== "welcome")
            .slice(-8)
            .map(({ role, text }) => ({ role, text })),
        }),
      });
      const data = (await response.json()) as {
        error?: string;
        answer?: string;
        sources?: HankSource[];
        references?: HankReference[];
      };
      if (!response.ok)
        throw new Error(data.error || "Hank could not answer that question");
      setMessages((current) => [
        ...current,
        {
          id: crypto.randomUUID(),
          role: "assistant",
          text: data.answer || "I could not find an answer in RPM.",
          sources: data.sources || [],
          references: data.references || [],
        },
      ]);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Hank could not answer that question",
      );
    } finally {
      setBusy(false);
    }
  };
  const navigate = (target: HankTarget) => {
    onNavigate(target);
    onClose();
  };
  return (
    <div
      className="rhino-ai-overlay"
      onMouseDown={(event) => {
        if (event.currentTarget === event.target) onClose();
      }}
    >
      <section
        className="rhino-ai-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Rhino AI assistant"
      >
        <header className="rhino-ai-header">
          <div className="hank-mark" aria-hidden="true" />
          <div>
            <span>RHINO AI</span>
            <h2>Hank</h2>
            <p>
              <i /> Live RPM search · schedules · AR · billing · job data
            </p>
          </div>
          <button onClick={onClose} aria-label="Close Rhino AI">
            ×
          </button>
        </header>
        <div className="rhino-ai-conversation">
          {messages.map((message) => (
            <article
              className={`hank-message ${message.role}`}
              key={message.id}
            >
              {message.role === "assistant" && (
                <b aria-label="Hank" />
              )}
              <div>
                {message.role === "assistant" && (
                  <span className="hank-answer-label">Direct answer</span>
                )}
                <p>{message.text}</p>
                {!!message.sources?.length && (
                  <div className="hank-sources">
                    <span className="hank-source-label">
                      Open supporting information
                    </span>
                    {message.sources.map((item) => (
                      <button
                        key={`${message.id}-${item.recordId}`}
                        onClick={() => navigate(item)}
                      >
                        <span>
                          <strong>{item.label}</strong>
                          <small>{item.detail}</small>
                        </span>
                        <i>Open →</i>
                      </button>
                    ))}
                  </div>
                )}
                {!!message.references?.length && (
                  <div className="hank-references">
                    <span className="hank-source-label">
                      Carrier sources
                    </span>
                    {message.references.map((item) => (
                      <a
                        key={`${message.id}-${item.id}`}
                        href={item.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <span>
                          <strong>{item.label}</strong>
                          <small>{item.detail}</small>
                        </span>
                        <i>Open ↗</i>
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </article>
          ))}
          {busy && (
            <article className="hank-message assistant thinking">
              <b aria-label="Hank" />
              <div>
                <p>Hank is checking RPM and carrier sources…</p>
                <span>
                  <i />
                  <i />
                  <i />
                </span>
              </div>
            </article>
          )}
        </div>
        {messages.length === 1 && (
          <div className="hank-suggestions">
            <span>TRY ASKING</span>
            <div>
              {suggestions.map((suggestion) => (
                <button key={suggestion} onClick={() => ask(suggestion)}>
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        )}
        {error && <p className="rhino-ai-error">{error}</p>}
        <form
          className="rhino-ai-composer"
          onSubmit={(event) => {
            event.preventDefault();
            void ask();
          }}
        >
          <textarea
            autoFocus
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void ask();
              }
            }}
            placeholder="Ask Hank about RPM data or carrier guidelines…"
            aria-label="Ask Hank"
            rows={2}
          />
          <button
            className="hank-send"
            disabled={!question.trim() || busy}
            aria-label="Send question to Hank"
          >
            ↑
          </button>
        </form>
        <footer>
          Hank searches the latest RPM records you are authorized to view each
          time you ask. Carrier guidance still depends on the written
          assignment, policy, state law, and assigned adjuster.
        </footer>
      </section>
    </div>
  );
}

function Shell({
  screen,
  setScreen,
  children,
  toast,
  projectName,
  projects,
  onOpenProject,
  activeProjectId,
  onHankNavigate,
  user,
}: {
  screen: Screen;
  setScreen: (s: Screen) => void;
  children: React.ReactNode;
  toast: string;
  projectName?: string;
  projects: ApiProject[];
  onOpenProject: (id: string, initialTab?: ProjectTab) => void;
  activeProjectId?: string;
  onHankNavigate: (target: HankTarget) => void;
  user?: ApiUser;
}) {
  const [searchOpen, setSearchOpen] = useState(false),
    [query, setQuery] = useState(""),
    [hankOpen, setHankOpen] = useState(false);
  const normalized = query.trim().toLowerCase();
  const matches = normalized
    ? projects
        .filter((project) =>
          [
            project.name,
            project.jobNumber,
            project.address,
            project.claimNumber,
          ].some((value) => (value || "").toLowerCase().includes(normalized)),
        )
        .slice(0, 8)
    : [];
  const openResult = (id: string) => {
    setSearchOpen(false);
    setQuery("");
    onOpenProject(id);
  };
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button
          className="logo-button"
          onClick={() => setScreen("dashboard")}
          aria-label="Company dashboard"
        >
          <Brand compact />
        </button>
        <div className="workspace-label">
          RPM <span>v1.0</span>
        </div>
        <nav>
          {navItems
            .filter(
              (item) => item.id !== "users" || user?.role === "Office Admin",
            )
            .map((item) => (
              <button
                key={item.id}
                className={screen === item.id ? "nav-item active" : "nav-item"}
                onClick={() => setScreen(item.id)}
              >
                <span>{item.icon}</span>
                {item.label}
              </button>
            ))}
        </nav>
        <div className="sidebar-bottom">
          <button className="nav-item">
            <span>?</span>Help & support
          </button>
          <button className="user-card" onClick={() => setScreen("login")}>
            <span className="avatar">JS</span>
            <span>
              <strong>Jacob Seabridge</strong>
              <small>Administrator</small>
            </span>
            <b>⋮</b>
          </button>
        </div>
      </aside>
      <div className="main-column">
        <header className="topbar">
          <div className="rpm-top-banner">
            <Brand compact />
            <div>
              <strong>Rhino Project Management</strong>
              {projectName && <span className="breadcrumb">{projectName}</span>}
            </div>
            <Brand compact />
          </div>
          <div className="top-actions">
            <button
              className="rhino-ai-button"
              onClick={() => setHankOpen(true)}
              aria-label="Open Rhino AI with Hank"
            >
              <span className="rhino-ai-button-logo" aria-hidden="true" />
              <b>Rhino AI</b>
            </button>
            <div
              className={searchOpen ? "project-search open" : "project-search"}
            >
              {searchOpen && (
                <>
                  <input
                    autoFocus
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        setSearchOpen(false);
                        setQuery("");
                      }
                      if (event.key === "Enter" && matches[0])
                        openResult(matches[0].id);
                    }}
                    placeholder="Project, job number, or address"
                    aria-label="Search projects"
                  />
                  {normalized && (
                    <div className="project-search-results">
                      {matches.length ? (
                        matches.map((project) => (
                          <button
                            key={project.id}
                            onClick={() => openResult(project.id)}
                          >
                            <strong>{projectDisplayName(project)}</strong>
                            <span>{project.address || "No address"}</span>
                          </button>
                        ))
                      ) : (
                        <p>No matching projects</p>
                      )}
                    </div>
                  )}
                </>
              )}
              <button
                className="icon-button"
                aria-label={searchOpen ? "Close search" : "Search projects"}
                onClick={() => {
                  setSearchOpen((value) => !value);
                  if (searchOpen) setQuery("");
                }}
              >
                {searchOpen ? "×" : "⌕"}
              </button>
            </div>
            <button
              className="icon-button notification"
              aria-label="Notifications"
            >
              ♢
            </button>
            <span className="avatar small">JS</span>
          </div>
        </header>
        <main className="content">{children}</main>
        <nav className="mobile-nav">
          {navItems
            .filter(
              (item) => item.id !== "users" || user?.role === "Office Admin",
            )
            .map((item) => (
              <button
                key={item.id}
                className={screen === item.id ? "active" : ""}
                onClick={() => setScreen(item.id)}
              >
                <span>{item.icon}</span>
                <small>{item.label.split(" ")[0]}</small>
              </button>
            ))}
        </nav>
      </div>
      {toast && (
        <div className="toast">
          <span>✓</span>
          {toast}
        </div>
      )}
      {hankOpen && (
        <RhinoAI
          activeProjectId={activeProjectId}
          onNavigate={onHankNavigate}
          onClose={() => setHankOpen(false)}
        />
      )}
    </div>
  );
}

function PageTitle({
  eyebrow,
  title,
  copy,
  action,
}: {
  eyebrow: string;
  title: string;
  copy: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{copy}</p>
      </div>
      {action}
    </div>
  );
}

function CheckoutPlaceholder({
  title,
  copy,
  icon,
}: {
  title: string;
  copy: string;
  icon: string;
}) {
  return (
    <>
      <PageTitle eyebrow="Planned operations module" title={title} copy={copy} />
      <section className="panel checkout-placeholder">
        <span aria-hidden="true">{icon}</span>
        <div>
          <div className="eyebrow">COMING IN A FUTURE RPM RELEASE</div>
          <h2>{title} checkout system</h2>
          <p>
            This navigation space is reserved for the future checkout workflow.
            No records or inventory actions are active yet.
          </p>
        </div>
        <strong>Placeholder</strong>
      </section>
    </>
  );
}

function Metric({
  label,
  value,
  meta,
  tone = "default",
}: {
  label: string;
  value: string;
  meta: string;
  tone?: string;
}) {
  return (
    <article className={`metric ${tone}`}>
      <div className="metric-label">
        {label}
        <span>↗</span>
      </div>
      <strong>{value}</strong>
      <small>{meta}</small>
    </article>
  );
}

function Dashboard({
  setScreen,
  projects,
  onOpen,
  onManage,
  flash,
  onProjectsChanged,
  refreshKey,
}: {
  setScreen: (s: Screen) => void;
  projects: ApiProject[];
  onOpen: (id: string) => void;
  onManage: (project: ApiProject, deleteMode?: boolean) => void;
  flash: (message: string) => void;
  onProjectsChanged: () => Promise<void>;
  refreshKey: number;
}) {
  const firstUnassigned = projects.find((project) => !project.superintendentId);
  return (
    <>
      <PageTitle
        eyebrow="Company dashboard"
        title="Good morning, Jacob."
        copy="Review every current job by project manager or superintendent, then open an RPM project workspace."
        action={
          <button className="primary" onClick={() => setScreen("import")}>
            Add project <span>＋</span>
          </button>
        }
      />
      <section className="metrics-grid">
        <Metric
          label="Active projects"
          value={String(projects.length)}
          meta={`${projects.filter((project) => project.status === "Pre-construction").length} pre-construction`}
        />
        <Metric
          label="Contract value"
          value={money(
            projects.reduce((sum, project) => sum + project.replacementCost, 0),
          )}
          meta="Imported Xactimate value"
        />
        <Metric
          label="Open actions"
          value="8"
          meta="3 need attention"
          tone="attention"
        />
        <Metric label="Field reports" value="0 / 5" meta="Due this week" />
      </section>
      {DESIGN_STUDIO_ENABLED && (
        <section className="design-studio-dashboard-callout">
          <div className="design-studio-dashboard-mark">✦</div>
          <div>
            <span>AI CUSTOMER VISUALIZATION</span>
            <h2>Design Studio</h2>
            <p>
              Transform existing-room photos into photorealistic restoration
              concepts using customer prompts and finish references.
            </p>
          </div>
          <button className="primary" onClick={() => setScreen("design-studio")}>
            Open Design Studio <span>→</span>
          </button>
        </section>
      )}
      <section className="dashboard-grid">
        <CurrentJobs
          flash={flash}
          onOpenProject={onOpen}
          onProjectsChanged={onProjectsChanged}
          refreshKey={refreshKey}
        />
        <article className="panel activity-panel">
          <div className="panel-title">
            <h2>Needs attention</h2>
            <span className="count">3</span>
          </div>
          <ul className="attention-list">
            <li>
              <span
                className={
                  firstUnassigned ? "attention-icon" : "attention-icon muted"
                }
              >
                {firstUnassigned ? "!" : "✓"}
              </span>
              <div>
                <strong>
                  {firstUnassigned
                    ? "Assign superintendent"
                    : "All projects assigned"}
                </strong>
                <small>
                  {firstUnassigned
                    ? `${firstUnassigned.name} · Project setup`
                    : "Every active job has a field owner"}
                </small>
              </div>
              <button
                onClick={() =>
                  firstUnassigned
                    ? onManage(firstUnassigned)
                    : setScreen("superintendent")
                }
              >
                {firstUnassigned ? "Assign" : "View portals"}
              </button>
            </li>
            <li>
              <span className="attention-icon">!</span>
              <div>
                <strong>Confirm flooring selection</strong>
                <small>Required before procurement</small>
              </div>
              <button onClick={() => setScreen("project")}>Review</button>
            </li>
            <li>
              <span className="attention-icon muted">◷</span>
              <div>
                <strong>Schedule customer kickoff</strong>
                <small>Target start is 5 days away</small>
              </div>
              <button onClick={() => setScreen("project")}>Review</button>
            </li>
          </ul>
        </article>
      </section>
      <section className="panel recent-panel">
        <div className="panel-title">
          <div>
            <h2>Recent activity</h2>
            <p>A live record of changes across your projects.</p>
          </div>
          <button className="text-button">View all activity</button>
        </div>
        <div className="activity-row">
          <span className="activity-avatar">JS</span>
          <div>
            <strong>Estimate imported</strong>
            <p>119 Xactimate line items reconciled to $21,081.63</p>
          </div>
          <time>Today · 9:42 AM</time>
        </div>
        <div className="activity-row">
          <span className="activity-avatar system">R</span>
          <div>
            <strong>Project created</strong>
            <p>New residence added to RPM</p>
          </div>
          <time>Yesterday · 4:18 PM</time>
        </div>
      </section>
    </>
  );
}

function MyProjects({
  user,
  projects,
  onOpen,
  onManage,
}: {
  user?: ApiUser;
  projects: ApiProject[];
  onOpen: (id: string) => void;
  onManage: (project: ApiProject) => void;
}) {
  const [arRecords, setArRecords] = useState<
      Array<{
        project: string;
        customer: string;
        projectManagerId: string;
        balance: number;
      }>
    >([]),
    [arLoading, setArLoading] = useState(true);
  const [sortBy, setSortBy] = useState("az");
  const managerId = projectManagerIdForDisplayName(
      user?.displayName || "Jacob Seabridge",
    ),
    isSuperintendent = Boolean(
      superintendentIdForDisplayName(user?.displayName || ""),
    );
  const mine = isSuperintendent
    ? projects
    : projects.filter((project) =>
        projectManagerIds(project).includes(managerId),
      );
  useEffect(() => {
    let active = true;
    if (isSuperintendent)
      return () => {
        active = false;
      };
    fetch("/api/ar-aging")
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to load AR");
        if (active) setArRecords(data.records || []);
      })
      .catch(() => {
        if (active) setArRecords([]);
      })
      .finally(() => {
        if (active) setArLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isSuperintendent]);
  const names = new Set(
      mine.map((project) => project.name.trim().toLowerCase()),
    ),
    myAr = arRecords.filter(
      (row) =>
        row.projectManagerId === managerId ||
        names.has((row.project || row.customer || "").trim().toLowerCase()),
    ),
    outstanding = myAr.reduce(
      (sum, row) => sum + (Number(row.balance) || 0),
      0,
    ),
    totalValue = mine.reduce(
      (sum, project) => sum + project.replacementCost,
      0,
    ),
    preconstruction = mine.filter(
      (project) => project.status === "Pre-construction",
    ).length,
    fieldBudget = totalValue * 0.7;
  const sortedMine = [...mine].sort((a, b) => {
    if (sortBy === "za")
      return projectDisplayName(b).localeCompare(projectDisplayName(a));
    if (sortBy === "newest")
      return (
        new Date(b.importedAt).getTime() - new Date(a.importedAt).getTime()
      );
    if (sortBy === "oldest")
      return (
        new Date(a.importedAt).getTime() - new Date(b.importedAt).getTime()
      );
    if (sortBy === "value-high") return b.replacementCost - a.replacementCost;
    if (sortBy === "value-low") return a.replacementCost - b.replacementCost;
    if (sortBy === "carrier")
      return (
        (a.carrier || "Unassigned").localeCompare(b.carrier || "Unassigned") ||
        projectDisplayName(a).localeCompare(projectDisplayName(b))
      );
    return projectDisplayName(a).localeCompare(projectDisplayName(b));
  });
  const displayName = user?.displayName || "Jacob Seabridge",
    role = user?.role || "Project Manager";
  return (
    <>
      <PageTitle
        eyebrow="Personal portfolio"
        title="My Projects"
        copy={`${displayName} · ${role} · Projects and financials assigned to your account.`}
        action={
          <label className="my-project-sort">
            <span>ORGANIZE PROJECTS</span>
            <select
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value)}
            >
              <option value="az">Name: A–Z</option>
              <option value="za">Name: Z–A</option>
              <option value="newest">Newest to oldest</option>
              <option value="oldest">Oldest to newest</option>
              <option value="value-high">Dollar amount: most to least</option>
              <option value="value-low">Dollar amount: least to most</option>
              <option value="carrier">Carrier / Self-pay</option>
            </select>
          </label>
        }
      />
      <section className="my-projects-banner">
        <div className="my-projects-avatar">
          {displayName
            .split(/\s+/)
            .map((part) => part[0])
            .slice(0, 2)
            .join("")}
        </div>
        <div>
          <small>LOGGED-IN PORTFOLIO</small>
          <h2>{displayName}</h2>
          <p>
            {isSuperintendent
              ? "Limited to projects assigned to you as superintendent."
              : "Full project-manager access to every project assigned to you."}
          </p>
        </div>
        <strong>
          {mine.length}
          <small>ASSIGNED PROJECTS</small>
        </strong>
      </section>
      <section className="metrics-grid my-project-metrics">
        <Metric
          label="My projects"
          value={String(mine.length)}
          meta={`${preconstruction} pre-construction`}
        />
        <Metric
          label="Total assigned value"
          value={money(totalValue)}
          meta="Current adjusted job values"
        />
        <Metric
          label="Outstanding AR"
          value={
            isSuperintendent
              ? "Restricted"
              : arLoading
                ? "Loading…"
                : money(outstanding)
          }
          meta={
            isSuperintendent
              ? "Financial access limited"
              : `${myAr.length} open receivable record${myAr.length === 1 ? "" : "s"}`
          }
          tone={outstanding ? "attention" : "default"}
        />
        <Metric
          label="Production budget"
          value={money(fieldBudget)}
          meta="70% combined field allowance"
        />
      </section>
      <section className="panel my-projects-panel">
        <div className="panel-title">
          <div>
            <h2>Assigned project list</h2>
            <p>
              Open the complete project workspace or update its assignment and
              details.
            </p>
          </div>
          <span className="count">{mine.length}</span>
        </div>
        {mine.length ? (
          <div className="my-project-list">
            {sortedMine.map((project) => (
              <article key={project.id}>
                <button
                  className="my-project-name"
                  onClick={() => onOpen(project.id)}
                >
                  <span className="tag orange">
                    {project.status.toUpperCase()}
                  </span>
                  <h3>{projectDisplayName(project)}</h3>
                  <p>{project.address}</p>
                </button>
                <dl>
                  <div>
                    <dt>JOB VALUE</dt>
                    <dd>{money(project.replacementCost)}</dd>
                  </div>
                  <div>
                    <dt>CARRIER / PAYMENT</dt>
                    <dd>{project.carrier || "Not set"}</dd>
                  </div>
                  <div>
                    <dt>CLAIM NUMBER</dt>
                    <dd>{project.claimNumber || "Not set"}</dd>
                  </div>
                  <div>
                    <dt>SUPERINTENDENT</dt>
                    <dd>{superintendentName(project.superintendentId)}</dd>
                  </div>
                  <div>
                    <dt>TARGET START</dt>
                    <dd>{shortDate(project.targetStart)}</dd>
                  </div>
                  <div>
                    <dt>ADDED</dt>
                    <dd>{shortDate(project.importedAt)}</dd>
                  </div>
                </dl>
                <div className="my-project-actions">
                  <button
                    className="primary"
                    onClick={() => onOpen(project.id)}
                  >
                    Open project
                  </button>
                  {!isSuperintendent && (
                    <button
                      className="secondary"
                      onClick={() => onManage(project)}
                    >
                      Edit
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="portal-empty">
            <span>◆</span>
            <strong>No projects assigned to {displayName}</strong>
            <p>
              Assign this user as a project manager or superintendent from Edit
              Project.
            </p>
          </div>
        )}
      </section>
    </>
  );
}

function Superintendent({
  projects,
  onOpen,
}: {
  projects: ApiProject[];
  onOpen: (id: string) => void;
}) {
  const firstAssigned = SUPERINTENDENTS.find((superintendent) =>
    projects.some((project) => project.superintendentId === superintendent.id),
  );
  const [selectedId, setSelectedId] = useState(
    firstAssigned?.id || SUPERINTENDENTS[0].id,
  );
  const [portalProjects, setPortalProjects] = useState<ApiProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const selectPortal = (id: string) => {
    setSelectedId(id);
    setLoading(true);
    setError("");
  };
  useEffect(() => {
    let active = true;
    fetch(`/api/rpms?superintendentId=${encodeURIComponent(selectedId)}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Unable to load assigned jobs");
        if (active) setPortalProjects(data.projects || []);
      })
      .catch((reason) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load assigned jobs",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);
  const selected = SUPERINTENDENTS.find(
    (superintendent) => superintendent.id === selectedId,
  )!;
  return (
    <>
      <PageTitle
        eyebrow="Superintendent portals"
        title={`${selected.name}’s job list`}
        copy="Projects appear here as soon as a project manager assigns them."
        action={
          <label className="portal-switcher">
            <span>VIEW PORTAL</span>
            <select
              className="text-input"
              value={selectedId}
              onChange={(event) => selectPortal(event.target.value)}
            >
              {SUPERINTENDENTS.map((superintendent) => (
                <option key={superintendent.id} value={superintendent.id}>
                  {superintendent.name}
                </option>
              ))}
            </select>
          </label>
        }
      />
      <section className="portal-summary">
        <div>
          <span>
            {selected.name
              .split(" ")
              .map((part) => part[0])
              .join("")}
          </span>
          <div>
            <small>ASSIGNED SUPERINTENDENT</small>
            <h2>{selected.name}</h2>
            <p>
              {portalProjects.length} active job
              {portalProjects.length === 1 ? "" : "s"} in this portal
            </p>
          </div>
        </div>
        <strong>
          {money(
            portalProjects.reduce(
              (sum, project) => sum + project.replacementCost,
              0,
            ),
          )}
          <small>TOTAL ASSIGNED VALUE</small>
        </strong>
      </section>
      {error && <p className="form-error">{error}</p>}
      {loading ? (
        <div className="portal-empty">Loading assigned jobs…</div>
      ) : portalProjects.length ? (
        <section className="portal-job-grid">
          {portalProjects.map((project) => (
            <article className="panel portal-job" key={project.id}>
              <div>
                <span className="tag orange">
                  {project.status.toUpperCase()}
                </span>
                <small>
                  {project.claimNumber
                    ? `Claim ${project.claimNumber}`
                    : project.id}
                </small>
              </div>
              <h3>{projectDisplayName(project)}</h3>
              <p>{project.address}</p>
              <dl>
                <div>
                  <dt>TOTAL JOB VALUE</dt>
                  <dd>{money(project.replacementCost)}</dd>
                </div>
                <div>
                  <dt>FIELD BUDGET · 70%</dt>
                  <dd>{money(project.replacementCost * 0.7)}</dd>
                </div>
                <div>
                  <dt>TARGET START</dt>
                  <dd>{shortDate(project.targetStart)}</dd>
                </div>
              </dl>
              <button
                className="primary wide"
                onClick={() => onOpen(project.id)}
              >
                Open job portal →
              </button>
            </article>
          ))}
        </section>
      ) : (
        <div className="portal-empty">
          <span>◇</span>
          <strong>No jobs assigned to {selected.name}</strong>
          <p>
            A project manager can assign a job from the project’s Edit screen.
          </p>
        </div>
      )}
    </>
  );
}

function nextBusinessDate(value: string) {
  const date = new Date(`${value}T12:00:00`);
  do date.setDate(date.getDate() + 1);
  while (date.getDay() === 0 || date.getDay() === 6);
  return date.toISOString().slice(0, 10);
}

function ScheduleTaskAdder({
  project,
  tasks,
  onTasksUpdated,
  flash,
}: {
  project?: ApiProject;
  tasks: ApiTask[];
  onTasksUpdated: (tasks: ApiTask[]) => void;
  flash: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [start, setStart] = useState("");
  const [finish, setFinish] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const begin = () => {
    const latest =
      tasks
        .map((task) => task.plannedFinish)
        .filter(Boolean)
        .sort()
        .at(-1) ||
      project?.targetStart ||
      new Date().toISOString().slice(0, 10);
    const next = tasks.length ? nextBusinessDate(latest) : latest;
    setStart(next);
    setFinish(next);
    setTitle("");
    setDescription("");
    setAssignedTo("");
    setError("");
    setOpen(true);
  };
  const save = async () => {
    if (!project || !title.trim() || !start || !finish) {
      setError("Enter the schedule item and valid start and finish dates.");
      return;
    }
    if (finish < start) {
      setError("Finish date must be on or after the start date.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/rpms", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          entity: "customTask",
          projectId: project.id,
          trade: title,
          description,
          assignedTo,
          plannedStart: start,
          plannedFinish: finish,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to add schedule item");
      onTasksUpdated(data.tasks || []);
      setOpen(false);
      flash(`${title.trim()} added to the project schedule`);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to add schedule item",
      );
    } finally {
      setBusy(false);
    }
  };
  if (!open)
    return (
      <div className="schedule-task-launch">
        <div>
          <strong>Need work that was not in the estimate?</strong>
          <span>
            Add a custom schedule item and it will appear in both schedule views
            and PDF reports.
          </span>
        </div>
        <button className="secondary" onClick={begin} disabled={!project}>
          Add schedule item ＋
        </button>
      </div>
    );
  return (
    <section className="schedule-task-adder">
      <header>
        <div>
          <span>MANUAL SCHEDULE ITEM</span>
          <h3>Add work that was not captured in the estimate</h3>
        </div>
        <button onClick={() => setOpen(false)} aria-label="Close schedule item">
          ×
        </button>
      </header>
      <div className="schedule-task-fields">
        <label>
          <span>SCHEDULE ITEM / TRADE</span>
          <input
            className="text-input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Example: Temporary protection"
          />
        </label>
        <label>
          <span>WHO IS DOING THE WORK</span>
          <input
            className="text-input"
            value={assignedTo}
            onChange={(event) => setAssignedTo(event.target.value)}
            placeholder="Subcontractor, crew, or in-house"
          />
        </label>
        <label>
          <span>START DATE</span>
          <input
            className="text-input"
            type="date"
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
        </label>
        <label>
          <span>FINISH DATE</span>
          <input
            className="text-input"
            type="date"
            value={finish}
            onChange={(event) => setFinish(event.target.value)}
          />
        </label>
        <label className="wide">
          <span>NOTES / DESCRIPTION</span>
          <input
            className="text-input"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Optional scope or coordination notes"
          />
        </label>
      </div>
      {error && <p className="form-error">{error}</p>}
      <footer>
        <button className="secondary" onClick={() => setOpen(false)}>
          Cancel
        </button>
        <button className="primary" onClick={save} disabled={busy}>
          {busy ? "Adding…" : "Add to schedule"}
        </button>
      </footer>
    </section>
  );
}

function Lookahead({
  project,
  projects,
  tasks,
  onProjectSelect,
  onTasksUpdated,
  flash,
}: {
  project?: ApiProject;
  projects: ApiProject[];
  tasks: ApiTask[];
  onProjectSelect: (id: string) => Promise<void>;
  onTasksUpdated: (tasks: ApiTask[]) => void;
  flash: (m: string) => void;
}) {
  const groups = Object.values(
    tasks.reduce<
      Record<
        string,
        {
          trade: string;
          tasks: ApiTask[];
          start: string;
          finish: string;
          value: number;
          assignedTo: string;
        }
      >
    >((result, task) => {
      const key = task.trade || "General Conditions";
      const group = result[key] || {
        trade: key,
        tasks: [],
        start: task.plannedStart,
        finish: task.plannedFinish,
        value: 0,
        assignedTo: "",
      };
      group.tasks.push(task);
      group.value += task.budget;
      if (task.assignedTo) {
        if (!group.assignedTo) group.assignedTo = task.assignedTo;
        else if (group.assignedTo !== task.assignedTo)
          group.assignedTo = "Multiple crews";
      }
      if (task.plannedStart < group.start) group.start = task.plannedStart;
      if (task.plannedFinish > group.finish) group.finish = task.plannedFinish;
      result[key] = group;
      return result;
    }, {}),
  ).sort(
    (a, b) => a.start.localeCompare(b.start) || a.trade.localeCompare(b.trade),
  );
  const [windowStart, setWindowStart] = useState("");
  const [editingTrade, setEditingTrade] = useState("");
  const [editStart, setEditStart] = useState("");
  const [editFinish, setEditFinish] = useState("");
  const [editAssignedTo, setEditAssignedTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [selecting, setSelecting] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [error, setError] = useState("");
  const [draggedTrade, setDraggedTrade] = useState("");
  const [dropTarget, setDropTarget] = useState("");
  const [slidingBar, setSlidingBar] = useState<{
    trade: string;
    mode: "move" | "resize-start" | "resize-finish";
    pointerId: number;
    originX: number;
    stepWidth: number;
    offset: number;
    minOffset: number;
    maxOffset: number;
  } | null>(null);
  const [excludeWeekends, setExcludeWeekends] = useState(false);
  const effectiveStart =
    windowStart || groups[0]?.start || new Date().toISOString().slice(0, 10);
  const dateAt = (offset: number) => {
    const date = new Date(`${effectiveStart}T12:00:00`);
    date.setDate(date.getDate() + offset);
    return date;
  };
  const isoAt = (offset: number) => dateAt(offset).toISOString().slice(0, 10);
  const calendarDays = Array.from({ length: 21 }, (_, index) => dateAt(index));
  const days = excludeWeekends
    ? calendarDays.filter((day) => day.getDay() !== 0 && day.getDay() !== 6)
    : calendarDays;
  const complete = tasks.filter((task) => task.status === "Complete").length;
  const moveWindow = (days: number) => {
    const next = new Date(`${effectiveStart}T12:00:00`);
    next.setDate(next.getDate() + days);
    setWindowStart(next.toISOString().slice(0, 10));
  };
  const shiftDate = (value: string, amount: number) => {
    const date = new Date(`${value}T12:00:00`);
    if (!excludeWeekends) {
      date.setDate(date.getDate() + amount);
      return date.toISOString().slice(0, 10);
    }
    const direction = amount < 0 ? -1 : 1;
    let remaining = Math.abs(amount);
    while (remaining) {
      date.setDate(date.getDate() + direction);
      if (date.getDay() !== 0 && date.getDay() !== 6) remaining--;
    }
    return date.toISOString().slice(0, 10);
  };
  const reportUrl = project
    ? `/api/schedule-report?projectId=${encodeURIComponent(project.id)}&mode=lookahead&windowStart=${encodeURIComponent(effectiveStart)}&excludeWeekends=${excludeWeekends ? "1" : "0"}`
    : "";
  const fullScheduleUrl = project
    ? `/api/schedule-report?projectId=${encodeURIComponent(project.id)}`
    : "";
  const emailLookahead = async () => {
    if (!project) {
      setError("Choose a project before sending its look-ahead.");
      return;
    }
    setSharing(true);
    setError("");
    try {
      const response = await fetch(reportUrl);
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error || "Unable to prepare the look-ahead PDF");
      }
      const blob = await response.blob();
      const displayName = projectDisplayName(project),
        slug =
          displayName
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, "") || "project";
      const file = new File([blob], `${slug}-three-week-look-ahead.pdf`, {
        type: "application/pdf",
      });
      const subject = `${displayName} | Three-Week Look-Ahead | ${shortDate(effectiveStart)}–${shortDate(isoAt(20))}`;
      const message = `Attached is the current three-week look-ahead for ${displayName} at ${project.address}.\n\nVisible window: ${shortDate(effectiveStart)}–${shortDate(isoAt(20))}\nView: ${excludeWeekends ? "Working days only" : "Full calendar"}\nGenerated from Rhino Project Management (RPM).`;
      const shareData = { title: subject, text: message, files: [file] };
      if (navigator.share && navigator.canShare?.(shareData)) {
        await navigator.share(shareData);
        flash("Look-ahead PDF opened for sending");
      } else {
        const anchor = document.createElement("a");
        anchor.href = URL.createObjectURL(blob);
        anchor.download = file.name;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
        window.location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${message}\n\nThe PDF has been downloaded—attach ${file.name} to this email.`)}`;
        flash("PDF downloaded and email draft opened");
      }
    } catch (reason) {
      if (reason instanceof Error && reason.name !== "AbortError")
        setError(reason.message || "Unable to prepare email");
    } finally {
      setSharing(false);
    }
  };
  const updateTradeSchedule = async (
    trade: string,
    plannedStart: string,
    plannedFinish: string,
    assignedTo?: string,
    chartAction?: "moved" | "resized",
  ) => {
    if (!project || !trade || !plannedStart || !plannedFinish || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/rpms", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          entity: "tradeSchedule",
          projectId: project.id,
          trade,
          plannedStart,
          plannedFinish,
          ...(assignedTo !== undefined ? { assignedTo } : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to update look-ahead");
      onTasksUpdated(data.tasks || []);
      setEditingTrade("");
      flash(
        `${trade} ${chartAction === "moved" ? "slid to new dates" : chartAction === "resized" ? "duration resized" : "updated"} · ${data.shiftedTrades || 0} later trade${data.shiftedTrades === 1 ? "" : "s"} recalculated`,
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to update look-ahead",
      );
    } finally {
      setBusy(false);
    }
  };
  const save = async () => {
    if (!project || !editingTrade || !editStart || !editFinish) {
      setError("Choose a trade and valid start and finish dates.");
      return;
    }
    if (editFinish < editStart) {
      setError("Finish date must be on or after the start date.");
      return;
    }
    await updateTradeSchedule(
      editingTrade,
      editStart,
      editFinish,
      editAssignedTo,
    );
  };
  const slideTrade = async (
    group: { trade: string; start: string; finish: string },
    offset: number,
  ) => {
    if (!offset) return;
    await updateTradeSchedule(
      group.trade,
      shiftDate(group.start, offset),
      shiftDate(group.finish, offset),
      undefined,
      "moved",
    );
  };
  const resizeTrade = async (
    group: { trade: string; start: string; finish: string },
    edge: "start" | "finish",
    offset: number,
  ) => {
    if (!offset) return;
    const plannedStart =
      edge === "start" ? shiftDate(group.start, offset) : group.start;
    const plannedFinish =
      edge === "finish" ? shiftDate(group.finish, offset) : group.finish;
    if (plannedFinish < plannedStart) return;
    await updateTradeSchedule(
      group.trade,
      plannedStart,
      plannedFinish,
      undefined,
      "resized",
    );
  };
  const applyStandardOrder = async () => {
    if (!project) {
      setError("Choose a project before rebuilding the look-ahead.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/rpms", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          entity: "regenerateSchedule",
          projectId: project.id,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(
          data.error || "Unable to apply standard reconstruction order",
        );
      onTasksUpdated(data.tasks || []);
      setWindowStart(data.tasks?.[0]?.plannedStart || project.targetStart);
      flash(
        "Three-week look-ahead rebuilt in the approved reconstruction order",
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to rebuild look-ahead",
      );
    } finally {
      setBusy(false);
    }
  };
  const chooseProject = async (id: string) => {
    if (!id || id === project?.id) return;
    setSelecting(true);
    setError("");
    setEditingTrade("");
    try {
      await onProjectSelect(id);
      setWindowStart("");
      flash("Three-week look-ahead loaded");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to load project",
      );
    } finally {
      setSelecting(false);
    }
  };
  const saveTradeOrder = async (order: string[]) => {
    if (!project || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/rpms", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          entity: "tradeOrder",
          projectId: project.id,
          trades: order,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to reorder trades");
      onTasksUpdated(data.tasks || []);
      setWindowStart(data.tasks?.[0]?.plannedStart || windowStart);
      flash("Trade order saved · all future dates updated");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to reorder trades",
      );
    } finally {
      setBusy(false);
      setDraggedTrade("");
      setDropTarget("");
    }
  };
  const moveTrade = (trade: string, direction: -1 | 1) => {
    const order = groups.map((group) => group.trade),
      index = order.indexOf(trade),
      next = index + direction;
    if (index < 0 || next < 0 || next >= order.length) return;
    [order[index], order[next]] = [order[next], order[index]];
    saveTradeOrder(order);
  };
  const dropTrade = (target: string) => {
    if (!draggedTrade || draggedTrade === target) {
      setDraggedTrade("");
      setDropTarget("");
      return;
    }
    const order = groups.map((group) => group.trade),
      from = order.indexOf(draggedTrade),
      to = order.indexOf(target);
    if (from < 0 || to < 0) return;
    const [moved] = order.splice(from, 1);
    order.splice(to, 0, moved);
    saveTradeOrder(order);
  };
  return (
    <>
      <PageTitle
        eyebrow="Field planning"
        title="Three-week look-ahead"
        copy={`${projectDisplayName(project)} · ${shortDate(effectiveStart)}–${shortDate(isoAt(20))}`}
        action={
          <div className="lookahead-report-actions">
            <a
              className="secondary"
              href={reportUrl || undefined}
              aria-disabled={!project}
            >
              Export 3-week PDF ↓
            </a>
            <a
              className="secondary"
              href={fullScheduleUrl || undefined}
              aria-disabled={!project}
            >
              Export full schedule ↓
            </a>
            <button
              className="primary"
              onClick={emailLookahead}
              disabled={!project || sharing}
            >
              {sharing ? "Preparing…" : "Email look-ahead ✉"}
            </button>
          </div>
        }
      />
      <section className="panel lookahead-project-picker">
        <div>
          <span className="eyebrow">Project selection</span>
          <h2>Choose a current job</h2>
          <p>Switch projects here without opening another workspace first.</p>
        </div>
        <label>
          <span>CURRENT JOB</span>
          <select
            className="text-input"
            value={project?.id || ""}
            onChange={(event) => chooseProject(event.target.value)}
            disabled={selecting}
          >
            <option value="">Choose a project</option>
            {projects.map((item) => (
              <option key={item.id} value={item.id}>
                {projectDisplayName(item)} · {item.address}
              </option>
            ))}
          </select>
          <small>
            {selecting
              ? "Loading schedule…"
              : `${projects.length} current job${projects.length === 1 ? "" : "s"} available`}
          </small>
        </label>
        {project && (
          <div className="lookahead-selected-project">
            <span className="tag orange">{project.status.toUpperCase()}</span>
            <strong>{projectDisplayName(project)}</strong>
            <small>
              {project.address} · {superintendentName(project.superintendentId)}
            </small>
          </div>
        )}
      </section>
      <section className="lookahead-metrics">
        <div>
          <small>ESTIMATE TRADES</small>
          <strong>{groups.length}</strong>
          <span>All imported trades preloaded</span>
        </div>
        <div>
          <small>SCOPE ITEMS</small>
          <strong>{tasks.length}</strong>
          <span>{complete} complete</span>
        </div>
        <div>
          <small>VISIBLE WINDOW</small>
          <strong>
            {excludeWeekends ? `${days.length} work days` : "21 calendar days"}
          </strong>
          <span>
            {shortDate(effectiveStart)}–{shortDate(isoAt(20))}
          </span>
        </div>
        <div>
          <small>PROJECT FINISH</small>
          <strong className="orange-text">
            {shortDate(groups.at(-1)?.finish || "")}
          </strong>
          <span>Moves automatically with edits</span>
        </div>
      </section>
      <ScheduleTaskAdder
        project={project}
        tasks={tasks}
        onTasksUpdated={onTasksUpdated}
        flash={flash}
      />
      <article className="panel gantt-panel">
        <div className="gantt-toolbar">
          <div>
            <h2>Trade Gantt planner</h2>
            <p>
              Drag trades up or down to change the sequence, or slide a bar
              left and right to change its dates. Drag either end of a bar to
              shorten or extend its duration. Later trades move automatically.
            </p>
          </div>
          <div className="gantt-window-controls">
            <button
              className={
                excludeWeekends ? "workdays-toggle active" : "workdays-toggle"
              }
              onClick={() => setExcludeWeekends((value) => !value)}
            >
              {excludeWeekends ? "Show weekends" : "Exclude weekends"}
            </button>
            <button onClick={() => moveWindow(-7)}>← Week</button>
            <label>
              <span>WINDOW START</span>
              <input
                className="text-input"
                type="date"
                value={effectiveStart}
                onChange={(event) => setWindowStart(event.target.value)}
              />
            </label>
            <button onClick={() => moveWindow(7)}>Week →</button>
            <button onClick={() => setWindowStart(groups[0]?.start || "")}>
              Project start
            </button>
            <button
              className="standard-order"
              onClick={applyStandardOrder}
              disabled={busy}
            >
              {busy ? "Updating…" : "Apply standard order"}
            </button>
          </div>
        </div>
        {error && <p className="form-error gantt-error">{error}</p>}
        {groups.length ? (
          <div className="gantt-scroll">
            <div className="gantt-calendar">
              <div className="gantt-label-head">
                <span>DRAG / TRADE / ESTIMATE SCOPE</span>
                <span>PLANNED DATES</span>
                <span>WHO IS DOING THE WORK</span>
              </div>
              <div
                className="gantt-days"
                style={{ gridTemplateColumns: `repeat(${days.length},1fr)` }}
              >
                {days.map((day) => (
                  <div
                    className={
                      day.getDay() === 0 || day.getDay() === 6 ? "weekend" : ""
                    }
                    key={day.toISOString()}
                  >
                    <small>
                      {day.toLocaleDateString("en-US", { weekday: "narrow" })}
                    </small>
                    <strong>{day.getDate()}</strong>
                    <span>
                      {day.toLocaleDateString("en-US", { month: "short" })}
                    </span>
                  </div>
                ))}
              </div>
              {groups.map((group, index) => {
                const firstVisible =
                    days[0]?.toISOString().slice(0, 10) || effectiveStart,
                  lastVisible =
                    days.at(-1)?.toISOString().slice(0, 10) || isoAt(20);
                const visible =
                  group.finish >= firstVisible && group.start <= lastVisible;
                const startIndex = days.findIndex(
                    (day) => day.toISOString().slice(0, 10) >= group.start,
                  ),
                  reverseIndex = [...days]
                    .reverse()
                    .findIndex(
                      (day) => day.toISOString().slice(0, 10) <= group.finish,
                    );
                const visibleStart = Math.max(0, startIndex),
                  visibleFinish =
                    reverseIndex < 0 ? -1 : days.length - 1 - reverseIndex;
                const done = group.tasks.filter(
                  (task) => task.status === "Complete",
                ).length;
                const editing = editingTrade === group.trade;
                const dragging = draggedTrade === group.trade,
                  over =
                    dropTarget === group.trade && draggedTrade !== group.trade;
                const slideOffset =
                  slidingBar?.trade === group.trade ? slidingBar.offset : 0;
                const gestureMode =
                  slidingBar?.trade === group.trade
                    ? slidingBar.mode
                    : undefined;
                const previewStart =
                  visibleStart +
                  (gestureMode === "move" || gestureMode === "resize-start"
                    ? slideOffset
                    : 0);
                const previewFinish =
                  visibleFinish +
                  (gestureMode === "move" || gestureMode === "resize-finish"
                    ? slideOffset
                    : 0);
                const previewStartDate =
                  gestureMode === "move" || gestureMode === "resize-start"
                    ? shiftDate(group.start, slideOffset)
                    : group.start;
                const previewFinishDate =
                  gestureMode === "move" || gestureMode === "resize-finish"
                    ? shiftDate(group.finish, slideOffset)
                    : group.finish;
                return (
                  <div
                    className={`${editing ? "gantt-row editing" : "gantt-row"}${dragging ? " dragging" : ""}${over ? " drag-over" : ""}`}
                    key={group.trade}
                    onDragOver={(event) => {
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      setDropTarget(group.trade);
                    }}
                    onDragLeave={() =>
                      dropTarget === group.trade && setDropTarget("")
                    }
                    onDrop={(event) => {
                      event.preventDefault();
                      dropTrade(group.trade);
                    }}
                  >
                    <div className="gantt-trade">
                      <button
                        className="gantt-drag-handle"
                        draggable={!busy}
                        onDragStart={(event) => {
                          setDraggedTrade(group.trade);
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", group.trade);
                        }}
                        onDragEnd={() => {
                          setDraggedTrade("");
                          setDropTarget("");
                        }}
                        aria-label={`Drag ${group.trade} to reorder`}
                        title="Drag to reorder"
                      >
                        ⋮⋮
                      </button>
                      <span>{index + 1}</span>
                      <div>
                        <strong>{group.trade}</strong>
                        <small>
                          {group.tasks.length} estimate item
                          {group.tasks.length === 1 ? "" : "s"} ·{" "}
                          {money(group.value)}
                        </small>
                      </div>
                      <div className="gantt-reorder-buttons">
                        <button
                          onClick={() => moveTrade(group.trade, -1)}
                          disabled={busy || index === 0}
                          aria-label={`Move ${group.trade} up`}
                        >
                          ↑
                        </button>
                        <button
                          onClick={() => moveTrade(group.trade, 1)}
                          disabled={busy || index === groups.length - 1}
                          aria-label={`Move ${group.trade} down`}
                        >
                          ↓
                        </button>
                      </div>
                    </div>
                    <div className="gantt-date-editor">
                      {editing ? (
                        <>
                          <input
                            className="text-input"
                            type="date"
                            value={editStart}
                            onChange={(event) =>
                              setEditStart(event.target.value)
                            }
                          />
                          <input
                            className="text-input"
                            type="date"
                            value={editFinish}
                            onChange={(event) =>
                              setEditFinish(event.target.value)
                            }
                          />
                          <div>
                            <button
                              className="save"
                              onClick={save}
                              disabled={busy}
                            >
                              {busy ? "Saving…" : "Save"}
                            </button>
                            <button onClick={() => setEditingTrade("")}>
                              Cancel
                            </button>
                          </div>
                        </>
                      ) : (
                        <button
                          onClick={() => {
                            setEditingTrade(group.trade);
                            setEditStart(group.start);
                            setEditFinish(group.finish);
                            setEditAssignedTo(
                              group.assignedTo === "Multiple crews"
                                ? ""
                                : group.assignedTo,
                            );
                            setError("");
                          }}
                        >
                          <strong>
                            {shortDate(group.start)}–{shortDate(group.finish)}
                          </strong>
                          <small>Edit dates</small>
                        </button>
                      )}
                    </div>
                    <div className="gantt-assignee">
                      {editing ? (
                        <input
                          className="text-input"
                          value={editAssignedTo}
                          onChange={(event) =>
                            setEditAssignedTo(event.target.value)
                          }
                          placeholder="Sub or in-house crew"
                        />
                      ) : (
                        <button
                          onClick={() => {
                            setEditingTrade(group.trade);
                            setEditStart(group.start);
                            setEditFinish(group.finish);
                            setEditAssignedTo(
                              group.assignedTo === "Multiple crews"
                                ? ""
                                : group.assignedTo,
                            );
                            setError("");
                          }}
                        >
                          <strong>{group.assignedTo || "Unassigned"}</strong>
                          <small>Edit crew / subcontractor</small>
                        </button>
                      )}
                    </div>
                    <div
                      className="gantt-track"
                      style={{
                        gridTemplateColumns: `repeat(${days.length},1fr)`,
                      }}
                    >
                      {days.map((day, dayIndex) => (
                        <i
                          className={
                            day.getDay() === 0 || day.getDay() === 6
                              ? "weekend"
                              : ""
                          }
                          key={dayIndex}
                        />
                      ))}
                      {visible && visibleFinish >= visibleStart ? (
                        <div
                          role="group"
                          tabIndex={0}
                          className={
                            `${done === group.tasks.length
                              ? "gantt-bar complete"
                              : done
                                ? "gantt-bar active"
                                : "gantt-bar"}${slidingBar?.trade === group.trade ? " sliding" : ""}`
                          }
                          style={{
                            left: `${(previewStart / days.length) * 100}%`,
                            width: `${((previewFinish - previewStart + 1) / days.length) * 100}%`,
                          }}
                          onPointerDown={(event) => {
                            if (busy) return;
                            event.preventDefault();
                            event.currentTarget.setPointerCapture(
                              event.pointerId,
                            );
                            const trackWidth =
                              event.currentTarget.parentElement?.getBoundingClientRect()
                                .width || 1;
                            setSlidingBar({
                              trade: group.trade,
                              mode: "move",
                              pointerId: event.pointerId,
                              originX: event.clientX,
                              stepWidth: trackWidth / days.length,
                              offset: 0,
                              minOffset: -visibleStart,
                              maxOffset: days.length - 1 - visibleFinish,
                            });
                          }}
                          onPointerMove={(event) => {
                            if (
                              slidingBar?.trade !== group.trade ||
                              slidingBar.pointerId !== event.pointerId
                            )
                              return;
                            const rawOffset = Math.round(
                              (event.clientX - slidingBar.originX) /
                                slidingBar.stepWidth,
                            );
                            const offset = Math.max(
                              slidingBar.minOffset,
                              Math.min(slidingBar.maxOffset, rawOffset),
                            );
                            if (offset !== slidingBar.offset)
                              setSlidingBar({ ...slidingBar, offset });
                          }}
                          onPointerUp={(event) => {
                            if (slidingBar?.trade !== group.trade) return;
                            const captureTarget = event.target as HTMLElement;
                            if (
                              captureTarget.hasPointerCapture?.(
                                event.pointerId,
                              )
                            )
                              captureTarget.releasePointerCapture(
                                event.pointerId,
                              );
                            const offset = slidingBar.offset;
                            const mode = slidingBar.mode;
                            setSlidingBar(null);
                            if (offset && mode === "move")
                              void slideTrade(group, offset);
                            else if (offset && mode === "resize-start")
                              void resizeTrade(group, "start", offset);
                            else if (offset && mode === "resize-finish")
                              void resizeTrade(group, "finish", offset);
                            else if (mode === "move") {
                              setEditingTrade(group.trade);
                              setEditStart(group.start);
                              setEditFinish(group.finish);
                              setEditAssignedTo(
                                group.assignedTo === "Multiple crews"
                                  ? ""
                                  : group.assignedTo,
                              );
                            }
                          }}
                          onPointerCancel={() => setSlidingBar(null)}
                          onKeyDown={(event) => {
                            if (event.key === "ArrowLeft") {
                              event.preventDefault();
                              void slideTrade(group, event.shiftKey ? -5 : -1);
                            } else if (event.key === "ArrowRight") {
                              event.preventDefault();
                              void slideTrade(group, event.shiftKey ? 5 : 1);
                            } else if (event.key === "Enter") {
                              setEditingTrade(group.trade);
                              setEditStart(group.start);
                              setEditFinish(group.finish);
                              setEditAssignedTo(
                                group.assignedTo === "Multiple crews"
                                  ? ""
                                  : group.assignedTo,
                              );
                            }
                          }}
                          aria-label={`Slide ${group.trade} dates left or right. Current dates ${group.start} through ${group.finish}`}
                          title={`${group.trade}: drag the bar to move it or drag either edge to resize it`}
                        >
                          {group.start >= firstVisible && (
                            <span
                              className="gantt-resize-handle start"
                              role="button"
                              tabIndex={0}
                              aria-label={`Change ${group.trade} start date`}
                              title="Drag to change start date"
                              onPointerDown={(event) => {
                                if (busy) return;
                                event.preventDefault();
                                event.stopPropagation();
                                event.currentTarget.setPointerCapture(
                                  event.pointerId,
                                );
                                const trackWidth =
                                  event.currentTarget.parentElement?.parentElement?.getBoundingClientRect()
                                    .width || 1;
                                setSlidingBar({
                                  trade: group.trade,
                                  mode: "resize-start",
                                  pointerId: event.pointerId,
                                  originX: event.clientX,
                                  stepWidth: trackWidth / days.length,
                                  offset: 0,
                                  minOffset: -visibleStart,
                                  maxOffset: visibleFinish - visibleStart,
                                });
                              }}
                              onKeyDown={(event) => {
                                event.stopPropagation();
                                if (
                                  event.key === "ArrowLeft" ||
                                  event.key === "ArrowRight"
                                ) {
                                  event.preventDefault();
                                  void resizeTrade(
                                    group,
                                    "start",
                                    event.key === "ArrowLeft" ? -1 : 1,
                                  );
                                }
                              }}
                            />
                          )}
                          <span className="gantt-bar-label">{group.trade}</span>
                          <small className="gantt-bar-progress">
                            {gestureMode
                              ? `${shortDate(previewStartDate)}–${shortDate(previewFinishDate)}`
                              : `${done}/${group.tasks.length}`}
                          </small>
                          {group.finish <= lastVisible && (
                            <span
                              className="gantt-resize-handle finish"
                              role="button"
                              tabIndex={0}
                              aria-label={`Change ${group.trade} finish date`}
                              title="Drag to change finish date"
                              onPointerDown={(event) => {
                                if (busy) return;
                                event.preventDefault();
                                event.stopPropagation();
                                event.currentTarget.setPointerCapture(
                                  event.pointerId,
                                );
                                const trackWidth =
                                  event.currentTarget.parentElement?.parentElement?.getBoundingClientRect()
                                    .width || 1;
                                setSlidingBar({
                                  trade: group.trade,
                                  mode: "resize-finish",
                                  pointerId: event.pointerId,
                                  originX: event.clientX,
                                  stepWidth: trackWidth / days.length,
                                  offset: 0,
                                  minOffset: -(visibleFinish - visibleStart),
                                  maxOffset: days.length - 1 - visibleFinish,
                                });
                              }}
                              onKeyDown={(event) => {
                                event.stopPropagation();
                                if (
                                  event.key === "ArrowLeft" ||
                                  event.key === "ArrowRight"
                                ) {
                                  event.preventDefault();
                                  void resizeTrade(
                                    group,
                                    "finish",
                                    event.key === "ArrowLeft" ? -1 : 1,
                                  );
                                }
                              }}
                            />
                          )}
                        </div>
                      ) : (
                        <span
                          className={
                            group.finish < firstVisible
                              ? "gantt-outside before"
                              : "gantt-outside after"
                          }
                        >
                          {group.finish < firstVisible
                            ? "← Before window"
                            : "After window →"}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="workspace-empty">
            Import an estimate to preload every trade into the three-week Gantt
            planner.
          </div>
        )}
      </article>
    </>
  );
}

const documentCategories = [
  "Estimate",
  "Change Order",
  "Billing",
  "Payment Order",
  "Statement of Work (SOW)",
  "Material Receipt",
  "Subcontractor Bid",
  "Contract",
  "Photo",
  "Other",
];

function isPdfDocument(document: ApiDocument) {
  return (
    document.contentType === "application/pdf" ||
    document.fileName.toLowerCase().endsWith(".pdf")
  );
}
function isImageDocument(document: ApiDocument) {
  return (
    ["image/jpeg", "image/png", "image/gif", "image/webp"].includes(
      document.contentType,
    ) || /\.(jpe?g|png|gif|webp)$/i.test(document.fileName)
  );
}
function canPreviewDocument(document: ApiDocument) {
  return isPdfDocument(document) || isImageDocument(document);
}

async function prepareDocumentUpload(source: File) {
  const shouldOptimize =
    source.type.startsWith("image/") &&
    source.type !== "image/svg+xml" &&
    source.size > 4 * 1024 * 1024;
  if (!shouldOptimize) return { file: source, optimized: false };
  try {
    const bitmap = await createImageBitmap(source);
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) {
      bitmap.close();
      return { file: source, optimized: false };
    }
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.84),
    );
    if (blob && blob.size < source.size) {
      const fileName = `${source.name.replace(/\.[^.]+$/, "") || "job-photo"}.jpg`;
      return {
        file: new File([blob], fileName, {
          type: "image/jpeg",
          lastModified: source.lastModified,
        }),
        optimized: true,
      };
    }
  } catch {}
  return { file: source, optimized: false };
}

function ProjectDocuments({
  projectId,
  flash,
  onScopeUpdated,
  changeOrderMode = false,
}: {
  projectId: string;
  flash: (message: string) => void;
  onScopeUpdated: (project: ApiProject, tasks: ApiTask[]) => void;
  changeOrderMode?: boolean;
}) {
  const [documents, setDocuments] = useState<ApiDocument[]>([]);
  const [documentCategory, setCategory] = useState(
    changeOrderMode ? "Change Order" : "Estimate",
  );
  const category = changeOrderMode ? "Change Order" : documentCategory;
  const [documentFilter, setFilter] = useState(
    changeOrderMode ? "Change Order" : "All",
  );
  const filter = changeOrderMode ? "Change Order" : documentFilter;
  const [title, setTitle] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState("");
  const [viewingDocument, setViewingDocument] = useState<ApiDocument | null>(
    null,
  );
  const [uploadProgress, setUploadProgress] = useState({
    complete: 0,
    total: 0,
  });
  const [processingScope, setProcessingScope] = useState("");
  const [syncingId, setSyncingId] = useState("");
  const photoDocuments = documents.filter(isImageDocument);
  useEffect(() => {
    let active = true;
    fetch(`/api/documents?projectId=${encodeURIComponent(projectId)}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Unable to load documents");
        if (active) setDocuments(data.documents || []);
      })
      .catch((reason) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load documents",
          );
      });
    return () => {
      active = false;
    };
  }, [projectId]);
  useEffect(() => {
    if (!viewingDocument) return;
    const navigate = (direction: number) => {
      if (!isImageDocument(viewingDocument)) return;
      const photos = documents.filter(isImageDocument),
        index = photos.findIndex((photo) => photo.id === viewingDocument.id);
      if (index >= 0 && photos.length > 1)
        setViewingDocument(
          photos[(index + direction + photos.length) % photos.length],
        );
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setViewingDocument(null);
      if (event.key === "ArrowLeft") navigate(-1);
      if (event.key === "ArrowRight") navigate(1);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [viewingDocument, documents]);
  const moveViewingPhoto = (direction: number) => {
    if (!viewingDocument || !isImageDocument(viewingDocument)) return;
    const index = photoDocuments.findIndex(
      (photo) => photo.id === viewingDocument.id,
    );
    if (index >= 0 && photoDocuments.length > 1)
      setViewingDocument(
        photoDocuments[
          (index + direction + photoDocuments.length) % photoDocuments.length
        ],
      );
  };
  const chooseFiles = (selection: FileList | null) => {
    const selected = Array.from(selection || []);
    setFiles(selected.slice(0, 20));
    setError(
      selected.length > 20
        ? "Only the first 20 files were selected. Upload those, then start another batch."
        : "",
    );
    if (selected.length !== 1) setTitle("");
  };
  const upload = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!files.length) {
      setError("Choose one or more files to upload.");
      return;
    }
    const selected = files.slice(0, 20);
    const uploadCategory = changeOrderMode ? "Change Order" : category;
    setBusy(true);
    setError("");
    setProcessingScope("");
    setUploadProgress({ complete: 0, total: selected.length });
    const uploaded: {
      index: number;
      document: ApiDocument;
      optimized: boolean;
      source: File;
    }[] = [];
    const failed: { file: File; message: string }[] = [];
    let cursor = 0;
    let complete = 0;
    const worker = async () => {
      while (true) {
        const index = cursor++;
        if (index >= selected.length) return;
        const source = selected[index];
        try {
          const prepared = await prepareDocumentUpload(source);
          const body = new FormData();
          body.append("projectId", projectId);
          body.append("category", uploadCategory);
          body.append("title", selected.length === 1 ? title : "");
          body.append("file", prepared.file);
          const response = await fetch("/api/documents", {
            method: "POST",
            body,
          });
          const data = await response.json();
          if (!response.ok)
            throw new Error(data.error || "Unable to upload file");
          uploaded.push({
            index,
            document: data.document,
            optimized: prepared.optimized,
            source,
          });
        } catch (reason) {
          failed.push({
            file: source,
            message:
              reason instanceof Error
                ? reason.message
                : "Unable to upload file",
          });
        } finally {
          complete += 1;
          setUploadProgress({ complete, total: selected.length });
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(3, selected.length) }, () => worker()),
    );
    const ordered = uploaded.sort((a, b) => a.index - b.index);
    if (ordered.length)
      setDocuments((current) => [
        ...ordered.map((item) => item.document),
        ...current,
      ]);
    const scopeWarnings: string[] = [];
    const syncedDocumentIds: string[] = [];
    let latestScopeUpdate: {
      project: ApiProject;
      tasks: ApiTask[];
      importType: string;
      itemCount: number;
      imported: boolean;
      addedValue: number;
      message?: string;
    } | null = null;
    if (uploadCategory === "Estimate" || uploadCategory === "Change Order") {
      for (const uploadedFile of ordered) {
        if (!uploadedFile.source.name.toLowerCase().endsWith(".pdf")) {
          scopeWarnings.push(
            `${uploadedFile.source.name}: automatic scope updates require an Xactimate PDF`,
          );
          continue;
        }
        try {
          setProcessingScope(
            `Reading ${uploadCategory.toLowerCase()} ${uploadedFile.index + 1} of ${ordered.length}…`,
          );
          const parsed = await parseXactimatePdf(uploadedFile.source);
          setProcessingScope(`Updating scope, schedule, and budget…`);
          const scopeResponse = await fetch("/api/scope-imports", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              projectId,
              documentId: uploadedFile.document.id,
              importType: uploadCategory,
              items: parsed.items,
              replacementCost:
                parsed.meta.replacementCost ||
                parsed.reconciliation.replacementCost,
              actualCashValue: parsed.meta.actualCashValue,
              measurements: parsed.measurements,
            }),
          });
          const scopeData = await scopeResponse.json();
          if (!scopeResponse.ok)
            throw new Error(
              scopeData.error || "Unable to update project scope",
            );
          latestScopeUpdate = scopeData;
          syncedDocumentIds.push(uploadedFile.document.id);
        } catch (reason) {
          scopeWarnings.push(
            `${uploadedFile.source.name}: ${reason instanceof Error ? reason.message : "scope import failed"}`,
          );
        }
      }
    }
    if (latestScopeUpdate) {
      onScopeUpdated(latestScopeUpdate.project, latestScopeUpdate.tasks);
      if (latestScopeUpdate.imported !== false)
        setDocuments((current) =>
          current.map((item) =>
            item.category === "Estimate"
              ? { ...item, scopeImported: item.id === syncedDocumentIds.at(-1) }
              : syncedDocumentIds.includes(item.id)
                ? { ...item, scopeImported: true }
                : item,
          ),
        );
      flash(
        latestScopeUpdate.imported === false
          ? latestScopeUpdate.message || "This estimate was already included"
          : latestScopeUpdate.importType === "Change Order"
            ? `Change order +${money(latestScopeUpdate.addedValue)} · total job value ${money(latestScopeUpdate.project.replacementCost)}`
            : `Estimate imported · ${latestScopeUpdate.itemCount} scope items · schedule and budget updated`,
      );
    }
    setFiles(failed.map((item) => item.file));
    if (!failed.length) {
      setTitle("");
      setCategory(changeOrderMode ? "Change Order" : "Estimate");
    }
    const messages = [];
    if (failed.length) {
      const names = failed
        .slice(0, 3)
        .map((item) => item.file.name)
        .join(", ");
      messages.push(
        `${failed.length} file${failed.length === 1 ? "" : "s"} could not be uploaded: ${names}${failed.length > 3 ? "…" : ""}. They remain selected so you can retry.`,
      );
    }
    if (scopeWarnings.length)
      messages.push(
        `Files were stored, but project data was not updated for ${scopeWarnings.join(" · ")}`,
      );
    if (messages.length) setError(messages.join(" "));
    const optimized = ordered.filter((item) => item.optimized).length;
    if (ordered.length && !latestScopeUpdate)
      flash(
        `${ordered.length} file${ordered.length === 1 ? "" : "s"} uploaded${optimized ? ` · ${optimized} photo${optimized === 1 ? "" : "s"} optimized` : ""}`,
      );
    setBusy(false);
    setProcessingScope("");
    setUploadProgress({ complete: 0, total: 0 });
  };
  const syncDocumentScope = async (document: ApiDocument) => {
    setSyncingId(document.id);
    setError("");
    try {
      const fileResponse = await fetch(
        `/api/documents?id=${encodeURIComponent(document.id)}&mode=view`,
      );
      if (!fileResponse.ok) throw new Error("Unable to read the stored PDF");
      const source = new File([await fileResponse.blob()], document.fileName, {
        type: document.contentType || "application/pdf",
      });
      const parsed = await parseXactimatePdf(source);
      const response = await fetch("/api/scope-imports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          projectId,
          documentId: document.id,
          importType: document.category,
          items: parsed.items,
          replacementCost:
            parsed.meta.replacementCost ||
            parsed.reconciliation.replacementCost,
          actualCashValue: parsed.meta.actualCashValue,
          measurements: parsed.measurements,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to update project scope");
      onScopeUpdated(data.project, data.tasks);
      if (data.imported !== false)
        setDocuments((current) =>
          current.map((item) =>
            item.category === "Estimate"
              ? { ...item, scopeImported: item.id === document.id }
              : item.id === document.id
                ? { ...item, scopeImported: true }
                : item,
          ),
        );
      flash(
        data.imported === false
          ? data.message || "This PDF is already synced"
          : document.category === "Change Order"
            ? `Change order +${money(data.addedValue)} · total job value ${money(data.project.replacementCost)}`
            : "Estimate synced · scope, schedule, and budget updated",
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to sync this PDF",
      );
    } finally {
      setSyncingId("");
    }
  };
  const remove = async (id: string) => {
    if (confirmDelete !== id) {
      setConfirmDelete(id);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/documents", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to delete document");
      setDocuments((current) =>
        current.filter((document) => document.id !== id),
      );
      if (viewingDocument?.id === id) setViewingDocument(null);
      setConfirmDelete("");
      flash("Document deleted");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to delete document",
      );
    } finally {
      setBusy(false);
    }
  };
  const visible = changeOrderMode
    ? documents.filter((document) => document.category === "Change Order")
    : filter === "All"
      ? documents
      : documents.filter((document) => document.category === filter);
  return (
    <>
      <div className="documents-workspace">
        <form className="document-upload" onSubmit={upload}>
          <div className="document-upload-head">
            <div>
              <span className="document-icon">⇧</span>
              <div>
                <h3>Add job documents</h3>
                <p>
                  Estimate and change order PDFs become live project scope
                  automatically.
                </p>
              </div>
            </div>
            <span>20 FILES · 50 MB EACH</span>
          </div>
          <div className="document-form-grid">
            <label>
              <span>DOCUMENT TYPE · APPLIES TO THIS BATCH</span>
              <select
                className="text-input"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                {documentCategories.map((value) => (
                  <option key={value}>{value}</option>
                ))}
              </select>
            </label>
            {(category === "Estimate" || category === "Change Order") && (
              <div className="scope-auto-note">
                <span>↻</span>
                <p>
                  <strong>Automatic production update</strong>This PDF will
                  update scope, trade schedule, milestones, job value, and the
                  70% field budget.
                </p>
              </div>
            )}
            <label>
              <span>DOCUMENT TITLE</span>
              <input
                className="text-input"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                disabled={files.length > 1}
                placeholder={
                  files.length > 1
                    ? "Each file will use its file name"
                    : "Defaults to file name"
                }
              />
            </label>
            <label className="document-file">
              <span>FILES</span>
              <input
                type="file"
                multiple
                accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx,.csv"
                onChange={(event) => {
                  chooseFiles(event.target.files);
                  event.target.value = "";
                }}
              />
              <b>
                {files.length
                  ? `${files.length} file${files.length === 1 ? "" : "s"} selected · ${fileSize(files.reduce((sum, file) => sum + file.size, 0))}`
                  : "Choose up to 20 photos, PDFs, documents, or spreadsheets"}
              </b>
              {files.length > 0 && (
                <small className="file-selection">
                  {files
                    .slice(0, 4)
                    .map((file) => file.name)
                    .join(" · ")}
                  {files.length > 4 ? ` · +${files.length - 4} more` : ""}
                </small>
              )}
            </label>
            <button className="primary" disabled={busy}>
              {busy
                ? processingScope ||
                  `Uploading ${uploadProgress.complete} of ${uploadProgress.total}…`
                : files.length
                  ? `Upload ${files.length} file${files.length === 1 ? "" : "s"}`
                  : "Choose files to upload"}
            </button>
          </div>
          {error && <p className="form-error">{error}</p>}
        </form>
        <div className="document-library">
          <div className="document-library-head">
            <div>
              <h3>Document library</h3>
              <p>
                {documents.length} file{documents.length === 1 ? "" : "s"}{" "}
                stored for this job · {photoDocuments.length} photo
                {photoDocuments.length === 1 ? "" : "s"}
              </p>
            </div>
            <div className="document-filters">
              {["All", ...documentCategories].map((value) => {
                const count =
                  value === "All"
                    ? documents.length
                    : documents.filter(
                        (document) => document.category === value,
                      ).length;
                return (
                  <button
                    key={value}
                    className={filter === value ? "active" : ""}
                    onClick={() => setFilter(value)}
                  >
                    {value}
                    <span>{count}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {visible.length ? (
            <div className="document-list">
              {visible.map((document) => (
                <article key={document.id}>
                  {isImageDocument(document) ? (
                    <button
                      className="document-thumbnail"
                      onClick={() => setViewingDocument(document)}
                      aria-label={`View ${document.title}`}
                    >
                      <img
                        loading="lazy"
                        src={`/api/documents?id=${encodeURIComponent(document.id)}&mode=view`}
                        alt={document.title}
                      />
                    </button>
                  ) : (
                    <span className="file-type">
                      {document.fileName
                        .split(".")
                        .pop()
                        ?.slice(0, 4)
                        .toUpperCase() || "FILE"}
                    </span>
                  )}
                  <div>
                    <strong>{document.title}</strong>
                    <small>
                      {document.category} · {document.fileName}
                    </small>
                  </div>
                  <div className="document-meta">
                    <span>{fileSize(document.size)}</span>
                    <span>
                      {new Date(document.uploadedAt).toLocaleDateString(
                        "en-US",
                        { month: "short", day: "numeric", year: "numeric" },
                      )}
                    </span>
                  </div>
                  <div className="document-actions">
                    {(document.category === "Estimate" ||
                      document.category === "Change Order") &&
                      document.fileName.toLowerCase().endsWith(".pdf") && (
                        <button
                          className={document.scopeImported ? "synced" : "sync"}
                          onClick={() => syncDocumentScope(document)}
                          disabled={
                            Boolean(document.scopeImported) ||
                            Boolean(syncingId)
                          }
                        >
                          {document.scopeImported
                            ? "Scope synced"
                            : syncingId === document.id
                              ? "Syncing…"
                              : "Sync scope"}
                        </button>
                      )}
                    {canPreviewDocument(document) && (
                      <button
                        className="view"
                        onClick={() => setViewingDocument(document)}
                      >
                        View
                      </button>
                    )}
                    <a
                      href={`/api/documents?id=${encodeURIComponent(document.id)}`}
                    >
                      Download
                    </a>
                    <button
                      className={confirmDelete === document.id ? "confirm" : ""}
                      onClick={() => remove(document.id)}
                      disabled={busy || Boolean(document.scopeImported)}
                      title={
                        document.scopeImported
                          ? "Linked scope documents cannot be deleted"
                          : undefined
                      }
                    >
                      {confirmDelete === document.id ? "Confirm" : "Delete"}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="documents-empty">
              <span>▤</span>
              <strong>
                No{" "}
                {filter === "All"
                  ? "job documents"
                  : filter.toLowerCase() + " files"}{" "}
                yet
              </strong>
              <p>Upload the first file using the form above.</p>
            </div>
          )}
        </div>
      </div>
      {viewingDocument && (
        <div
          className="document-viewer-backdrop"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) setViewingDocument(null);
          }}
        >
          <section
            className="document-viewer"
            role="dialog"
            aria-modal="true"
            aria-label={`View ${viewingDocument.title}`}
          >
            <header>
              <div>
                <span>
                  {viewingDocument.category}
                  {isImageDocument(viewingDocument) && photoDocuments.length > 1
                    ? ` · ${photoDocuments.findIndex((photo) => photo.id === viewingDocument.id) + 1} OF ${photoDocuments.length}`
                    : ""}
                </span>
                <h3>{viewingDocument.title}</h3>
                <p>
                  {viewingDocument.fileName} · {fileSize(viewingDocument.size)}
                </p>
              </div>
              <div>
                <a
                  href={`/api/documents?id=${encodeURIComponent(viewingDocument.id)}`}
                >
                  Download
                </a>
                <button
                  onClick={() => setViewingDocument(null)}
                  aria-label="Close document viewer"
                >
                  ×
                </button>
              </div>
            </header>
            <div className="document-viewer-body">
              {isPdfDocument(viewingDocument) ? (
                <iframe
                  title={viewingDocument.title}
                  src={`/api/documents?id=${encodeURIComponent(viewingDocument.id)}&mode=view`}
                />
              ) : (
                <>
                  <button
                    className="photo-viewer-arrow previous"
                    onClick={() => moveViewingPhoto(-1)}
                    disabled={photoDocuments.length < 2}
                    aria-label="Previous project photo"
                  >
                    ‹
                  </button>
                  <img
                    src={`/api/documents?id=${encodeURIComponent(viewingDocument.id)}&mode=view`}
                    alt={viewingDocument.title}
                  />
                  <button
                    className="photo-viewer-arrow next"
                    onClick={() => moveViewingPhoto(1)}
                    disabled={photoDocuments.length < 2}
                    aria-label="Next project photo"
                  >
                    ›
                  </button>
                </>
              )}
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function ProjectReports({
  projectId,
  onStartReport,
}: {
  projectId: string;
  onStartReport: () => void;
}) {
  const [reports, setReports] = useState<ApiDailyReport[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [viewingPhoto, setViewingPhoto] = useState<DailyReportPhoto | null>(
    null,
  );
  useEffect(() => {
    let active = true;
    fetch(`/api/daily-reports?projectId=${encodeURIComponent(projectId)}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Unable to load daily reports");
        if (active) {
          const rows = data.reports || [];
          setReports(rows);
          setSelectedId((current) =>
            rows.some((report: ApiDailyReport) => report.id === current)
              ? current
              : rows[0]?.id || "",
          );
        }
      })
      .catch((reason) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load daily reports",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);
  const selected =
    reports.find((report) => report.id === selectedId) || reports[0];
  const projectReportPhotos = reports.flatMap((report) => report.photos);
  useEffect(() => {
    if (!viewingPhoto) return;
    const navigate = (direction: number) => {
      const photos = reports.flatMap((report) => report.photos),
        index = photos.findIndex((photo) => photo.id === viewingPhoto.id);
      if (index >= 0 && photos.length > 1)
        setViewingPhoto(
          photos[(index + direction + photos.length) % photos.length],
        );
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setViewingPhoto(null);
      if (event.key === "ArrowLeft") navigate(-1);
      if (event.key === "ArrowRight") navigate(1);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [viewingPhoto, reports]);
  const moveReportPhoto = (direction: number) => {
    if (!viewingPhoto) return;
    const index = projectReportPhotos.findIndex(
      (photo) => photo.id === viewingPhoto.id,
    );
    if (index >= 0 && projectReportPhotos.length > 1)
      setViewingPhoto(
        projectReportPhotos[
          (index + direction + projectReportPhotos.length) %
            projectReportPhotos.length
        ],
      );
  };
  return (
    <>
      <div className="report-archive">
        <div className="workspace-heading report-archive-heading">
          <div>
            <h3>Completed daily reports</h3>
            <p>
              Every submitted field report, note, and site photo for this job.
            </p>
          </div>
          <button className="primary" onClick={onStartReport}>
            New daily report
          </button>
        </div>
        {error && <p className="form-error">{error}</p>}
        {loading ? (
          <div className="report-loading">Loading project reports…</div>
        ) : reports.length ? (
          <div className="report-archive-layout">
            <div className="report-inbox">
              <div className="report-inbox-label">
                <span>▣</span>
                <div>
                  <strong>Project report dropbox</strong>
                  <small>
                    {reports.length} completed report
                    {reports.length === 1 ? "" : "s"}
                  </small>
                </div>
              </div>
              {reports.map((report) => (
                <button
                  key={report.id}
                  className={selected?.id === report.id ? "active" : ""}
                  onClick={() => setSelectedId(report.id)}
                >
                  <span className="report-date-box">
                    <strong>
                      {new Date(
                        report.reportDate + "T12:00:00",
                      ).toLocaleDateString("en-US", { day: "2-digit" })}
                    </strong>
                    <small>
                      {new Date(report.reportDate + "T12:00:00")
                        .toLocaleDateString("en-US", { month: "short" })
                        .toUpperCase()}
                    </small>
                  </span>
                  <span>
                    <strong>
                      {new Date(
                        report.reportDate + "T12:00:00",
                      ).toLocaleDateString("en-US", {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                      })}
                    </strong>
                    <small>
                      {report.crewCount} crew · {report.photos.length} photo
                      {report.photos.length === 1 ? "" : "s"}
                    </small>
                  </span>
                  <b>→</b>
                </button>
              ))}
            </div>
            {selected && (
              <article className="report-detail">
                <header>
                  <div>
                    <span>COMPLETED DAILY REPORT</span>
                    <h3>
                      {new Date(
                        selected.reportDate + "T12:00:00",
                      ).toLocaleDateString("en-US", {
                        weekday: "long",
                        month: "long",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </h3>
                    <p>
                      Submitted by {selected.submittedBy} ·{" "}
                      {new Date(selected.submittedAt).toLocaleString("en-US", {
                        month: "short",
                        day: "numeric",
                        hour: "numeric",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                  <em>COMPLETE</em>
                </header>
                <div className="report-detail-facts">
                  <div>
                    <small>CREW ON SITE</small>
                    <strong>{selected.crewCount}</strong>
                  </div>
                  <div>
                    <small>SAFETY</small>
                    <strong>
                      {selected.safetyClear
                        ? "No incidents"
                        : "Incident / concern noted"}
                    </strong>
                  </div>
                  <div>
                    <small>PHOTOS</small>
                    <strong>{selected.photos.length}</strong>
                  </div>
                </div>
                <div className="report-notes">
                  <section>
                    <small>WORK PERFORMED</small>
                    <p>
                      {selected.workPerformed || "No work summary entered."}
                    </p>
                  </section>
                  <section>
                    <small>DELIVERIES RECEIVED</small>
                    <p>{selected.deliveries || "No deliveries recorded."}</p>
                  </section>
                  <section>
                    <small>ISSUES, DELAYS OR DECISIONS</small>
                    <p>{selected.issues || "No issues recorded."}</p>
                  </section>
                </div>
                <div className="report-photo-section">
                  <div>
                    <h4>Site photos</h4>
                    <span>{selected.photos.length} attached</span>
                  </div>
                  {selected.photos.length ? (
                    <div className="report-photo-grid">
                      {selected.photos.map((photo) => (
                        <button
                          key={photo.id}
                          onClick={() => setViewingPhoto(photo)}
                        >
                          <img
                            src={`/api/daily-reports?photoId=${encodeURIComponent(photo.id)}`}
                            alt={photo.fileName}
                          />
                          <span>{photo.fileName}</span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div className="report-no-photos">
                      No photos were attached to this report.
                    </div>
                  )}
                </div>
              </article>
            )}
          </div>
        ) : (
          <div className="report-drop-empty">
            <span>▣</span>
            <strong>No completed daily reports yet</strong>
            <p>
              Submit the first field report and it will appear in this project’s
              report dropbox.
            </p>
            <button className="primary" onClick={onStartReport}>
              Create daily report
            </button>
          </div>
        )}
      </div>
      {viewingPhoto && (
        <div
          className="document-viewer-backdrop"
          onMouseDown={(event) => {
            if (event.currentTarget === event.target) setViewingPhoto(null);
          }}
        >
          <section
            className="document-viewer report-photo-viewer"
            role="dialog"
            aria-modal="true"
            aria-label={`View ${viewingPhoto.fileName}`}
          >
            <header>
              <div>
                <span>
                  DAILY REPORT PHOTO
                  {projectReportPhotos.length > 1
                    ? ` · ${projectReportPhotos.findIndex((photo) => photo.id === viewingPhoto.id) + 1} OF ${projectReportPhotos.length}`
                    : ""}
                </span>
                <h3>{viewingPhoto.fileName}</h3>
              </div>
              <div>
                <button
                  onClick={() => setViewingPhoto(null)}
                  aria-label="Close photo viewer"
                >
                  ×
                </button>
              </div>
            </header>
            <div className="document-viewer-body">
              <button
                className="photo-viewer-arrow previous"
                onClick={() => moveReportPhoto(-1)}
                disabled={projectReportPhotos.length < 2}
                aria-label="Previous project photo"
              >
                ‹
              </button>
              <img
                src={`/api/daily-reports?photoId=${encodeURIComponent(viewingPhoto.id)}`}
                alt={viewingPhoto.fileName}
              />
              <button
                className="photo-viewer-arrow next"
                onClick={() => moveReportPhoto(1)}
                disabled={projectReportPhotos.length < 2}
                aria-label="Next project photo"
              >
                ›
              </button>
            </div>
          </section>
        </div>
      )}
    </>
  );
}

function milestoneProgressPercent(status: string) {
  if (status === "Complete") return 100;
  if (status.includes("75%")) return 75;
  if (status.includes("50%")) return 50;
  if (status.startsWith("In Progress")) return 25;
  return 0;
}
function milestoneStatusControl(
  status: string,
  onChange: (status: string) => void,
) {
  const phase =
    status === "Complete"
      ? "Complete"
      : status === "Not Started"
        ? "Not Started"
        : "In Progress";
  return (
    <div className="milestone-status-controls">
      <select
        className="text-input"
        value={phase}
        onChange={(event) =>
          onChange(
            event.target.value === "In Progress"
              ? "In Progress · 25%"
              : event.target.value,
          )
        }
      >
        <option>Not Started</option>
        <option>In Progress</option>
        <option>Complete</option>
      </select>
      {phase === "In Progress" && (
        <select
          className="text-input"
          value={
            status.startsWith("In Progress") && status !== "In Progress"
              ? status
              : "In Progress · 25%"
          }
          onChange={(event) => onChange(event.target.value)}
          aria-label="Milestone progress percentage"
        >
          <option>In Progress · 25%</option>
          <option>In Progress · 50%</option>
          <option>In Progress · 75%</option>
        </select>
      )}
    </div>
  );
}

function ProjectMilestones({ projectId }: { projectId: string }) {
  const blank = { title: "", targetDate: "", status: "Not Started", notes: "" };
  const [milestones, setMilestones] = useState<ApiMilestone[]>([]);
  const [editingId, setEditingId] = useState("");
  const [draft, setDraft] = useState(blank);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState("");
  useEffect(() => {
    let active = true;
    fetch(`/api/milestones?projectId=${encodeURIComponent(projectId)}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Unable to load milestones");
        if (active) setMilestones(data.milestones || []);
      })
      .catch((reason) => {
        if (active)
          setError(
            reason instanceof Error
              ? reason.message
              : "Unable to load milestones",
          );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);
  const beginEdit = (milestone: ApiMilestone) => {
    setEditingId(milestone.id);
    setAdding(false);
    setDraft({
      title: milestone.title,
      targetDate: milestone.targetDate,
      status:
        milestone.status === "In Progress"
          ? "In Progress · 25%"
          : milestone.status,
      notes: milestone.notes,
    });
    setConfirmDelete("");
  };
  const cancel = () => {
    setEditingId("");
    setAdding(false);
    setDraft(blank);
    setConfirmDelete("");
  };
  const save = async () => {
    if (!draft.title.trim()) {
      setError("Enter a milestone title.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/milestones", {
        method: adding ? "POST" : "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          adding ? { projectId, ...draft } : { id: editingId, ...draft },
        ),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to save milestone");
      setMilestones((current) =>
        adding
          ? [...current, data.milestone]
          : current.map((item) =>
              item.id === editingId ? data.milestone : item,
            ),
      );
      cancel();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to save milestone",
      );
    } finally {
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    if (confirmDelete !== id) {
      setConfirmDelete(id);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/milestones", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to delete milestone");
      setMilestones((current) => current.filter((item) => item.id !== id));
      setConfirmDelete("");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to delete milestone",
      );
    } finally {
      setBusy(false);
    }
  };
  const complete = milestones.filter(
    (item) => item.status === "Complete",
  ).length;
  const progress = milestones.length
    ? Math.round(
        milestones.reduce(
          (sum, item) => sum + milestoneProgressPercent(item.status),
          0,
        ) / milestones.length,
      )
    : 0;
  return (
    <div className="milestone-editor">
      <div className="workspace-heading">
        <div>
          <h3>Job milestones</h3>
          <p>
            Trade milestones are created automatically from the imported scope.
            Dates, names, notes, and status remain editable.
          </p>
        </div>
        <button
          className="primary"
          onClick={() => {
            setAdding(true);
            setEditingId("");
            setDraft(blank);
          }}
        >
          Add milestone
        </button>
      </div>
      <div className="milestone-overview">
        <div>
          <span>OVERALL MILESTONE PROGRESS</span>
          <strong>{progress}%</strong>
        </div>
        <div className="progress">
          <i style={{ width: `${progress}%` }} />
        </div>
        <small>
          {complete} of {milestones.length} complete
        </small>
      </div>
      {error && <p className="form-error">{error}</p>}
      {adding && (
        <article className="milestone-edit-card">
          <span className="milestone-marker">＋</span>
          <div className="milestone-edit-fields">
            <input
              className="text-input"
              value={draft.title}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  title: event.target.value,
                }))
              }
              placeholder="Milestone title"
            />
            <div>
              <input
                className="text-input"
                type="date"
                value={draft.targetDate}
                onChange={(event) =>
                  setDraft((current) => ({
                    ...current,
                    targetDate: event.target.value,
                  }))
                }
              />
              {milestoneStatusControl(draft.status, (status) =>
                setDraft((current) => ({ ...current, status })),
              )}
            </div>
            <textarea
              className="short"
              value={draft.notes}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  notes: event.target.value,
                }))
              }
              placeholder="Milestone notes"
            />
          </div>
          <div className="milestone-edit-actions">
            <button className="primary" onClick={save} disabled={busy}>
              Save
            </button>
            <button className="secondary" onClick={cancel}>
              Cancel
            </button>
          </div>
        </article>
      )}
      {loading ? (
        <div className="workspace-empty">Loading milestones…</div>
      ) : milestones.length ? (
        <div className="editable-milestone-list">
          {milestones.map((milestone, index) =>
            editingId === milestone.id ? (
              <article className="milestone-edit-card" key={milestone.id}>
                <span
                  className={
                    milestone.status === "Complete"
                      ? "milestone-marker complete"
                      : "milestone-marker"
                  }
                >
                  {milestone.status === "Complete" ? "✓" : index + 1}
                </span>
                <div className="milestone-edit-fields">
                  <input
                    className="text-input"
                    value={draft.title}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        title: event.target.value,
                      }))
                    }
                  />
                  <div>
                    <input
                      className="text-input"
                      type="date"
                      value={draft.targetDate}
                      onChange={(event) =>
                        setDraft((current) => ({
                          ...current,
                          targetDate: event.target.value,
                        }))
                      }
                    />
                    {milestoneStatusControl(draft.status, (status) =>
                      setDraft((current) => ({ ...current, status })),
                    )}
                  </div>
                  <textarea
                    className="short"
                    value={draft.notes}
                    onChange={(event) =>
                      setDraft((current) => ({
                        ...current,
                        notes: event.target.value,
                      }))
                    }
                  />
                </div>
                <div className="milestone-edit-actions">
                  <button className="primary" onClick={save} disabled={busy}>
                    Save
                  </button>
                  <button className="secondary" onClick={cancel}>
                    Cancel
                  </button>
                </div>
              </article>
            ) : (
              <article key={milestone.id}>
                <span
                  className={
                    milestone.status === "Complete"
                      ? "milestone-marker complete"
                      : "milestone-marker"
                  }
                >
                  {milestone.status === "Complete"
                    ? "✓"
                    : milestone.status.startsWith("In Progress")
                      ? `${milestoneProgressPercent(milestone.status)}%`
                      : index + 1}
                </span>
                <div className="milestone-record">
                  <div>
                    <strong>{milestone.title}</strong>
                    {milestone.trade && <span>{milestone.trade}</span>}
                  </div>
                  <p>{milestone.notes || "No milestone notes."}</p>
                  <small>
                    {milestone.targetDate
                      ? `Target ${shortDate(milestone.targetDate)}`
                      : "No target date"}{" "}
                    · {milestone.status}
                  </small>
                </div>
                <div className="milestone-record-actions">
                  <button onClick={() => beginEdit(milestone)}>Edit</button>
                  <button
                    className={confirmDelete === milestone.id ? "confirm" : ""}
                    onClick={() => remove(milestone.id)}
                  >
                    {confirmDelete === milestone.id ? "Confirm" : "Delete"}
                  </button>
                </div>
              </article>
            ),
          )}
        </div>
      ) : (
        <div className="workspace-empty">
          Import an estimate to generate trade milestones, or add one manually.
        </div>
      )}
    </div>
  );
}

function ProjectSchedule({
  project,
  tasks,
  onTasksUpdated,
  flash,
}: {
  project: ApiProject;
  tasks: ApiTask[];
  onTasksUpdated: (tasks: ApiTask[]) => void;
  flash: (message: string) => void;
}) {
  const groups = Object.values(
    tasks.reduce<
      Record<
        string,
        {
          trade: string;
          tasks: ApiTask[];
          rcv: number;
          start: string;
          finish: string;
          assignedTo: string;
        }
      >
    >((result, task) => {
      const key = task.trade || "General";
      const group = result[key] || {
        trade: key,
        tasks: [],
        rcv: 0,
        start: task.plannedStart,
        finish: task.plannedFinish,
        assignedTo: "",
      };
      group.tasks.push(task);
      group.rcv += task.budget;
      if (task.assignedTo) {
        if (!group.assignedTo) group.assignedTo = task.assignedTo;
        else if (group.assignedTo !== task.assignedTo)
          group.assignedTo = "Multiple crews";
      }
      if (task.plannedStart < group.start) group.start = task.plannedStart;
      if (task.plannedFinish > group.finish) group.finish = task.plannedFinish;
      result[key] = group;
      return result;
    }, {}),
  ).sort(
    (a, b) => a.start.localeCompare(b.start) || a.trade.localeCompare(b.trade),
  );
  const productionBudget = project.replacementCost * 0.7;
  const tradeCaps = allocateTradeAmounts(groups, productionBudget);
  const [editingTrade, setEditingTrade] = useState("");
  const [start, setStart] = useState("");
  const [finish, setFinish] = useState("");
  const [assignedTo, setAssignedTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const save = async () => {
    if (!start || !finish) {
      setError("Choose a start and finish date.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/rpms", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          entity: "tradeSchedule",
          projectId: project.id,
          trade: editingTrade,
          plannedStart: start,
          plannedFinish: finish,
          assignedTo,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to update schedule");
      const replacements = new Map(
        (data.tasks as ApiTask[]).map((task) => [task.id, task]),
      );
      onTasksUpdated(tasks.map((task) => replacements.get(task.id) || task));
      setEditingTrade("");
      flash(`${editingTrade} schedule updated`);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to update schedule",
      );
    } finally {
      setBusy(false);
    }
  };
  const regenerate = async () => {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/rpms", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          entity: "regenerateSchedule",
          projectId: project.id,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to build trade schedule");
      onTasksUpdated(data.tasks || []);
      setEditingTrade("");
      flash("Trade schedule rebuilt in construction order");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to build trade schedule",
      );
    } finally {
      setBusy(false);
    }
  };
  const toggleTrade = async (group: (typeof groups)[number]) => {
    const complete = group.tasks.every((task) => task.status === "Complete");
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/rpms", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          entity: "tradeStatus",
          projectId: project.id,
          trade: group.trade,
          status: complete ? "Not Started" : "Complete",
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to update trade status");
      onTasksUpdated(data.tasks || []);
      flash(
        complete
          ? `${group.trade} reopened`
          : `${group.trade} marked complete · ${data.updatedItems} scope items updated`,
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to update trade status",
      );
    } finally {
      setBusy(false);
    }
  };
  const scheduleStart = groups[0]?.start || project.targetStart;
  const scheduleFinish = groups.at(-1)?.finish || project.targetStart;
  const completedTrades = groups.filter((group) =>
    group.tasks.every((task) => task.status === "Complete"),
  ).length;
  return (
    <div className="trade-schedule schedule-board">
      <div className="workspace-heading">
        <div>
          <h3>Trade production schedule</h3>
          <p>
            All estimate lines from the same trade are rolled into one schedule
            activity. Dates and completion remain tied to every underlying scope
            item.
          </p>
        </div>
        <div className="schedule-heading-actions">
          <a
            className="secondary"
            href={`/api/schedule-report?projectId=${encodeURIComponent(project.id)}`}
          >
            Full schedule PDF ↓
          </a>
          <button className="primary" onClick={regenerate} disabled={busy}>
            {busy ? "Updating…" : "Rebuild from estimate"}
          </button>
        </div>
      </div>
      <div className="schedule-overview">
        <div>
          <small>PROJECT WINDOW</small>
          <strong>
            {shortDate(scheduleStart)} → {shortDate(scheduleFinish)}
          </strong>
          <span>Business-day sequencing</span>
        </div>
        <div>
          <small>TRADE ACTIVITIES</small>
          <strong>{groups.length}</strong>
          <span>One schedule item per trade</span>
        </div>
        <div>
          <small>COMPLETED TRADES</small>
          <strong>
            {completedTrades} / {groups.length}
          </strong>
          <span>
            {groups.length
              ? Math.round((completedTrades / groups.length) * 100)
              : 0}
            % complete
          </span>
        </div>
        <div>
          <small>70% FIELD BUDGET</small>
          <strong>{money(productionBudget)}</strong>
          <span>Based on adjusted job value</span>
        </div>
      </div>
      <ScheduleTaskAdder
        project={project}
        tasks={tasks}
        onTasksUpdated={onTasksUpdated}
        flash={flash}
      />
      {error && <p className="form-error">{error}</p>}
      {groups.length ? (
        <div className="trade-rollup-table">
          <div className="trade-rollup-row head">
            <span>DONE</span>
            <span>ORDER / TRADE</span>
            <span>ESTIMATE SCOPE</span>
            <span>PLANNED DATES</span>
            <span>WHO IS DOING THE WORK</span>
            <span>FIELD COST CAP</span>
            <span>STATUS</span>
            <span>ACTIONS</span>
          </div>
          {groups.map((group, index) => {
            const done = group.tasks.filter(
              (task) => task.status === "Complete",
            ).length;
            const complete = done === group.tasks.length;
            const active =
              !complete &&
              group.tasks.some(
                (task) =>
                  task.status === "In Progress" || task.status === "Complete",
              );
            const cap = tradeCaps.get(group.trade) || 0;
            const editing = editingTrade === group.trade;
            return (
              <div
                className={
                  editing ? "trade-rollup-row editing" : "trade-rollup-row"
                }
                key={group.trade}
              >
                <span>
                  <button
                    className={
                      complete ? "trade-complete checked" : "trade-complete"
                    }
                    onClick={() => toggleTrade(group)}
                    disabled={busy}
                    aria-label={`${complete ? "Reopen" : "Complete"} ${group.trade}`}
                  >
                    {complete ? "✓" : ""}
                  </button>
                </span>
                <span>
                  <b>{index + 1}</b>
                  <div>
                    <strong>{group.trade}</strong>
                    <small>
                      Phase {index + 1} of {groups.length}
                    </small>
                  </div>
                </span>
                <span>
                  <strong>
                    {group.tasks.length} line item
                    {group.tasks.length === 1 ? "" : "s"}
                  </strong>
                  <small>{money(group.rcv)} combined estimate value</small>
                </span>
                <span>
                  {editing ? (
                    <div className="rollup-date-edit">
                      <input
                        className="text-input"
                        type="date"
                        value={start}
                        onChange={(event) => setStart(event.target.value)}
                      />
                      <span>→</span>
                      <input
                        className="text-input"
                        type="date"
                        value={finish}
                        onChange={(event) => setFinish(event.target.value)}
                      />
                    </div>
                  ) : (
                    <>
                      <strong>
                        {shortDate(group.start)} — {shortDate(group.finish)}
                      </strong>
                      <small>Later trades cascade after edits</small>
                    </>
                  )}
                </span>
                <span>
                  {editing ? (
                    <input
                      className="text-input"
                      value={assignedTo}
                      onChange={(event) => setAssignedTo(event.target.value)}
                      placeholder="Sub or in-house crew"
                    />
                  ) : (
                    <>
                      <strong>{group.assignedTo || "Unassigned"}</strong>
                      <small>Subcontractor or in-house</small>
                    </>
                  )}
                </span>
                <span>
                  <strong>{money(cap)}</strong>
                  <small>70% trade allowance</small>
                </span>
                <span>
                  <em
                    className={
                      complete
                        ? "status-chip complete"
                        : active
                          ? "status-chip active"
                          : "status-chip"
                    }
                  >
                    {complete
                      ? "Complete"
                      : active
                        ? "In Progress"
                        : "Not Started"}
                  </em>
                  <small>
                    {done} of {group.tasks.length} items complete
                  </small>
                </span>
                <span>
                  {editing ? (
                    <>
                      <button className="save" onClick={save} disabled={busy}>
                        Save schedule
                      </button>
                      <button onClick={() => setEditingTrade("")}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => {
                        setEditingTrade(group.trade);
                        setStart(group.start);
                        setFinish(group.finish);
                        setAssignedTo(
                          group.assignedTo === "Multiple crews"
                            ? ""
                            : group.assignedTo,
                        );
                        setError("");
                      }}
                    >
                      Edit schedule
                    </button>
                  )}
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="workspace-empty">
          Import an estimate to automatically create one schedule activity for
          every trade.
        </div>
      )}
      <p className="budget-footnote">
        The PDF report uses these live trade dates and statuses, including
        completed work and every remaining activity.
      </p>
    </div>
  );
}

function ProjectBudget({
  project,
  tasks,
}: {
  project: ApiProject;
  tasks: ApiTask[];
}) {
  const groups = Object.values(
    tasks.reduce<Record<string, { trade: string; items: number; rcv: number }>>(
      (result, task) => {
        const key = task.trade || "General";
        const group = result[key] || { trade: key, items: 0, rcv: 0 };
        group.items += 1;
        group.rcv += task.budget;
        result[key] = group;
        return result;
      },
      {},
    ),
  ).sort((a, b) => b.rcv - a.rcv);
  const scopeTotal = groups.reduce((sum, group) => sum + group.rcv, 0);
  const productionBudget = project.replacementCost * 0.7;
  const retained = project.replacementCost - productionBudget;
  const tradeCaps = allocateTradeAmounts(groups, productionBudget);
  const retainedAmounts = allocateTradeAmounts(groups, retained);
  return (
    <div className="budget-view">
      <div className="budget-policy">
        <span>70 / 30 PRODUCTION POLICY</span>
        <h3>{money(productionBudget)} available to build the job</h3>
        <p>
          RPM automatically allocates 70% of the current job value to field
          production and distributes it across trades in proportion to each
          trade’s scope value.
        </p>
      </div>
      <div className="budget-summary-grid">
        <div>
          <small>CURRENT JOB VALUE</small>
          <strong>{money(project.replacementCost)}</strong>
          <span>Base estimate plus change orders</span>
        </div>
        <div>
          <small>PRODUCTION BUDGET · 70%</small>
          <strong className="orange-text">{money(productionBudget)}</strong>
          <span>Superintendent cost ceiling</span>
        </div>
        <div>
          <small>RETAINED · 30%</small>
          <strong>{money(retained)}</strong>
          <span>Overhead, risk, and margin</span>
        </div>
        <div>
          <small>TRADES FUNDED</small>
          <strong>{groups.length}</strong>
          <span>{tasks.length} imported scope items</span>
        </div>
      </div>
      {groups.length ? (
        <div className="budget-table production-budget-table">
          <div className="budget-row budget-head">
            <span>TRADE</span>
            <span>ITEMS</span>
            <span>SCOPE RCV</span>
            <span>% OF SCOPE</span>
            <span>FIELD COST CAP</span>
            <span>RETAINED 30%</span>
          </div>
          {groups.map((group) => {
            const share = scopeTotal ? group.rcv / scopeTotal : 0;
            const cap = tradeCaps.get(group.trade) || 0;
            const margin = retainedAmounts.get(group.trade) || 0;
            return (
              <div className="budget-row" key={group.trade}>
                <span>
                  <strong>{group.trade}</strong>
                </span>
                <span>{group.items}</span>
                <span>{money(group.rcv)}</span>
                <span>{(share * 100).toFixed(1)}%</span>
                <span>
                  <strong className="trade-cap">{money(cap)}</strong>
                </span>
                <span>{money(margin)}</span>
              </div>
            );
          })}
          <div className="budget-row budget-total">
            <span>
              <strong>PROJECT TOTAL</strong>
            </span>
            <span>{tasks.length}</span>
            <span>{money(scopeTotal)}</span>
            <span>100%</span>
            <span>
              <strong>{money(productionBudget)}</strong>
            </span>
            <span>
              <strong>{money(retained)}</strong>
            </span>
          </div>
        </div>
      ) : (
        <div className="workspace-empty">
          Import an estimate to calculate the 70% trade production budget.
        </div>
      )}
      <p className="budget-footnote">
        Uploading an approved change order automatically increases the job
        value, appends its scope, and recalculates every trade’s production
        allowance.
      </p>
    </div>
  );
}

function Project({
  flash,
  project,
  tasks,
  onManage,
  onStartReport,
  onTasksUpdated,
  onScopeUpdated,
  initialTab = "milestones",
}: {
  flash: (m: string) => void;
  project?: ApiProject;
  tasks: ApiTask[];
  onManage: (project: ApiProject, deleteMode?: boolean) => void;
  onStartReport: (projectId: string) => void;
  onTasksUpdated: (tasks: ApiTask[]) => void;
  onScopeUpdated: (project: ApiProject, tasks: ApiTask[]) => void;
  initialTab?: ProjectTab;
}) {
  const [tab, setTab] = useState<ProjectTab>(initialTab);
  const [costs, setCosts] = useState<ProjectCost[]>([]);
  const [costsLoading, setCostsLoading] = useState(true);
  const [costsError, setCostsError] = useState("");
  const projectId = project?.id || "";
  useEffect(() => {
    if (!projectId) return;
    let active = true;
    fetch(`/api/project-costs?projectId=${encodeURIComponent(projectId)}`)
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok)
          throw new Error(data.error || "Unable to load project costs");
        return data;
      })
      .then((data) => {
        if (active) {
          setCosts(data.costs || []);
          setCostsError("");
        }
      })
      .catch((reason) => {
        if (active)
          setCostsError(
            reason instanceof Error
              ? reason.message
              : "Unable to load project costs",
          );
      })
      .finally(() => {
        if (active) setCostsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId]);
  if (!project)
    return (
      <section className="panel empty-project">
        <span>◇</span>
        <h1>No project selected</h1>
        <p>Choose a project from the company dashboard.</p>
      </section>
    );
  const complete = tasks.filter((task) => task.status === "Complete").length;
  const progress = tasks.length
    ? Math.round((complete / tasks.length) * 100)
    : 0;
  const scopeTotal = tasks.reduce((sum, task) => sum + task.budget, 0);
  const tradeGroups = Object.values(
    tasks.reduce<
      Record<
        string,
        {
          trade: string;
          tasks: ApiTask[];
          budget: number;
          tax: number;
          overheadProfit: number;
          acv: number;
          start: string;
          finish: string;
        }
      >
    >((groups, task) => {
      const key = task.trade || "General";
      const group = groups[key] || {
        trade: key,
        tasks: [],
        budget: 0,
        tax: 0,
        overheadProfit: 0,
        acv: 0,
        start: task.plannedStart,
        finish: task.plannedFinish,
      };
      group.tasks.push(task);
      group.budget += task.budget;
      group.tax += task.tax || 0;
      group.overheadProfit += task.overheadProfit || 0;
      group.acv += task.actualCashValue || task.budget;
      if (task.plannedStart < group.start) group.start = task.plannedStart;
      if (task.plannedFinish > group.finish) group.finish = task.plannedFinish;
      groups[key] = group;
      return groups;
    }, {}),
  ).sort((a, b) => a.start.localeCompare(b.start));
  const changeOrderCount = tasks.filter(
    (task) => task.sourceType === "Change Order",
  ).length;
  const netCosts = costs
    .filter((cost) => cost.costType !== "Credit")
    .reduce((sum, cost) => sum + cost.amount, 0);
  const productionBudget = project.replacementCost * 0.7;
  const tabs: [typeof tab, string, string][] = [
    ["milestones", "Milestones", String(tradeGroups.length)],
    ["scope", "Scope", String(tasks.length)],
    ["materials", "Materials", ""],
    ["schedule", "Schedule", String(tasks.length)],
    ["budget", "Budget", money(productionBudget)],
    ["costs", "Costs", costs.length ? String(costs.length) : ""],
    ["billing", "Billing & Payments", ""],
    [
      "changeorders",
      "Change Orders",
      changeOrderCount ? String(changeOrderCount) : "",
    ],
    ["reports", "Daily Reports", ""],
    ["portals", "External Portals", ""],
    ["documents", "Documents", ""],
  ];
  const view =
    tab === "milestones" ? (
      <ProjectMilestones projectId={project.id} />
    ) : tab === "scope" ? (
      <div className="project-register">
        <div className="workspace-heading">
          <div>
            <h3>Job scope</h3>
            <p>{tasks.length} Xactimate line items assigned to this project.</p>
          </div>
          <span>{money(scopeTotal)}</span>
        </div>
        <div className="scope-register-head">
          <span>LINE / AREA</span>
          <span>TRADE & DESCRIPTION</span>
          <span>QUANTITY</span>
          <span>RCV</span>
          <span>STATUS</span>
        </div>
        {tasks.map((task) => (
          <div className="scope-register-row" key={task.id}>
            <span>
              <strong>#{task.sourceLineItem || "—"}</strong>
              <small>
                {task.room}
                {task.sourceType === "Change Order" && (
                  <b className="scope-source">CHANGE ORDER</b>
                )}
              </small>
            </span>
            <span>
              <strong>{task.trade}</strong>
              <small>{task.description}</small>
            </span>
            <span>
              {task.quantity?.toLocaleString() || "—"} {task.unit || ""}
            </span>
            <span>{money(task.budget)}</span>
            <em
              className={
                task.status === "Complete"
                  ? "status-chip complete"
                  : "status-chip"
              }
            >
              {task.status}
            </em>
          </div>
        ))}
      </div>
    ) : tab === "materials" ? (
      <ProjectMaterials
        projectId={project.id}
        projectName={project.name}
        tasks={tasks}
      />
    ) : tab === "schedule" ? (
      <ProjectSchedule
        project={project}
        tasks={tasks}
        onTasksUpdated={onTasksUpdated}
        flash={flash}
      />
    ) : tab === "budget" ? (
      <CostAwareProjectBudget
        project={project}
        tasks={tasks}
        costs={costs}
        loading={costsLoading}
      />
    ) : tab === "costs" ? (
      <ProjectCosts
        projectId={project.id}
        trades={[
          ...new Set(tasks.map((task) => task.trade).filter(Boolean)),
        ].sort()}
        productionBudget={productionBudget}
        costs={costs}
        loading={costsLoading}
        error={costsError}
        onCostsChange={setCosts}
        onProjectChange={(updated) =>
          onScopeUpdated({ ...project, ...updated }, tasks)
        }
        flash={flash}
      />
    ) : tab === "billing" ? (
      <ProjectBilling
        projectId={project.id}
        jobValue={project.replacementCost}
        flash={flash}
      />
    ) : tab === "changeorders" ? (
      <ProjectDocuments
        projectId={project.id}
        flash={flash}
        onScopeUpdated={onScopeUpdated}
        changeOrderMode
      />
    ) : tab === "reports" ? (
      <ProjectReports
        projectId={project.id}
        onStartReport={() => onStartReport(project.id)}
      />
    ) : tab === "portals" ? (
      <ProjectPortals
        projectId={project.id}
        projectName={project.name}
        flash={flash}
      />
    ) : (
      <ProjectDocuments
        projectId={project.id}
        flash={flash}
        onScopeUpdated={onScopeUpdated}
      />
    );
  return (
    <>
      <div className="project-heading">
        <div>
          <div className="eyebrow">
            {project.jobNumber ? `JOB ${project.jobNumber}` : project.id}
            {project.claimNumber ? ` · CLAIM ${project.claimNumber}` : ""}
          </div>
          <div className="title-line">
            <h1>{projectDisplayName(project)}</h1>
            <span className="tag orange">{project.status.toUpperCase()}</span>
          </div>
          <p>
            {project.address} ·{" "}
            {project.carrier || "Carrier / self-pay not set"} ·{" "}
            {project.lossType} · Superintendent:{" "}
            {superintendentName(project.superintendentId)}
          </p>
        </div>
        <div className="project-heading-actions">
          <button
            className="project-delete"
            onClick={() => onManage(project, true)}
          >
            Delete
          </button>
          <button className="secondary" onClick={() => onManage(project)}>
            Edit project
          </button>
          <button className="primary" onClick={() => setTab("documents")}>
            Add document
          </button>
        </div>
      </div>
      <section className="project-summary">
        <div>
          <small>TOTAL JOB VALUE</small>
          <strong>{money(project.replacementCost)}</strong>
          <span>
            {costsLoading
              ? `70% field budget ${money(productionBudget)}`
              : `${money(netCosts)} spent · ${money(productionBudget - netCosts)} remaining`}
          </span>
        </div>
        <div>
          <small>PROGRESS</small>
          <strong>{progress}%</strong>
          <div className="progress">
            <i style={{ width: `${progress}%` }} />
          </div>
        </div>
        <div>
          <small>TARGET START</small>
          <strong>{shortDate(project.targetStart)}</strong>
          <span>{project.status}</span>
        </div>
        <div>
          <small>OPEN ACTIONS</small>
          <strong className="orange-text">{tasks.length - complete}</strong>
          <span>
            {
              tasks.filter(
                (task) =>
                  task.priority === "High" && task.status !== "Complete",
              ).length
            }{" "}
            high priority
          </span>
        </div>
      </section>
      <section className="panel project-workspace">
        <div className="project-tabs">
          {tabs.map(([id, label, count]) => (
            <button
              key={id}
              className={tab === id ? "active" : ""}
              onClick={() => setTab(id)}
            >
              {label}
              {count && <span>{count}</span>}
            </button>
          ))}
        </div>
        <div className="project-tab-content">{view}</div>
      </section>
    </>
  );
}

function ProjectManager({
  project,
  initialDelete = false,
  onClose,
  onSaved,
  onDeleted,
}: {
  project: ApiProject;
  initialDelete?: boolean;
  onClose: () => void;
  onSaved: (project: ApiProject) => void;
  onDeleted: (id: string) => void;
}) {
  const [form, setForm] = useState({
    ...project,
    replacementCost: String(project.replacementCost),
    actualCashValue: String(project.actualCashValue),
  });
  const [managerIds, setManagerIds] = useState<string[]>(
    projectManagerIds(project),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(initialDelete);
  const update = (field: string, value: string) =>
    setForm((current) => ({ ...current, [field]: value }));
  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/rpms", {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          entity: "project",
          id: project.id,
          jobNumber: form.jobNumber,
          claimNumber: form.claimNumber,
          carrier: form.carrier,
          name: form.name,
          address: form.address,
          lossType: form.lossType,
          targetStart: form.targetStart,
          replacementCost: Number(form.replacementCost),
          actualCashValue: Number(form.actualCashValue),
          status: form.status,
          superintendentId: form.superintendentId,
          projectManagers: managerIds,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save project");
      onSaved(data.project);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to save project",
      );
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/rpms", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ id: project.id }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to delete project");
      onDeleted(project.id);
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to delete project",
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form className="project-modal" onSubmit={save}>
        <div className="modal-head">
          <div>
            <div className="eyebrow">Manage project</div>
            <h2>{projectDisplayName(project)}</h2>
            <p>{project.id}</p>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Close"
          >
            ×
          </button>
        </div>
        <div className="assignment-callout">
          <span>PROJECT OWNERSHIP</span>
          <strong>
            {managerIds.map(projectManagerName).join(" / ") ||
              "Project manager unassigned"}{" "}
            · {superintendentName(form.superintendentId)}
          </strong>
          <p>
            Assignments synchronize with the Current Job List and superintendent
            portal.
          </p>
        </div>
        <div className="intake-form-grid">
          <label>
            <span>Job number</span>
            <input
              className="text-input"
              value={form.jobNumber || ""}
              onChange={(e) => update("jobNumber", e.target.value)}
              placeholder="Example: 26-1047"
            />
          </label>
          <label>
            <span>Claim number</span>
            <input
              className="text-input"
              value={form.claimNumber || ""}
              onChange={(e) => update("claimNumber", e.target.value)}
              placeholder="Insurance claim number"
            />
          </label>
          <label>
            <span>Insurance carrier / payment</span>
            <input
              className="text-input"
              value={form.carrier || ""}
              onChange={(e) => update("carrier", e.target.value)}
              placeholder="Carrier name or Self-Pay"
            />
          </label>
          <label>
            <span>Project name *</span>
            <input
              className="text-input"
              value={form.name}
              onChange={(e) => update("name", e.target.value)}
            />
          </label>
          <label>
            <span>Status</span>
            <select
              className="text-input"
              value={form.status}
              onChange={(e) => update("status", e.target.value)}
            >
              <option>Pre-construction</option>
              <option>Active</option>
              <option>On hold</option>
              <option>Complete</option>
            </select>
          </label>
          <label className="full">
            <span>Property address *</span>
            <input
              className="text-input"
              value={form.address}
              onChange={(e) => update("address", e.target.value)}
            />
          </label>
          <label>
            <span>Type of loss</span>
            <select
              className="text-input"
              value={form.lossType}
              onChange={(e) => update("lossType", e.target.value)}
            >
              <option>Not specified</option>
              <option>Water non-weather</option>
              <option>Water weather</option>
              <option>Fire</option>
              <option>Smoke</option>
              <option>Wind</option>
              <option>Other</option>
            </select>
          </label>
          <label>
            <span>Assigned superintendent</span>
            <select
              className="text-input"
              value={form.superintendentId || ""}
              onChange={(e) => update("superintendentId", e.target.value)}
            >
              <option value="">Unassigned</option>
              {SUPERINTENDENTS.map((superintendent) => (
                <option key={superintendent.id} value={superintendent.id}>
                  {superintendent.name}
                </option>
              ))}
            </select>
          </label>
          <fieldset className="project-manager-picker full">
            <legend>PROJECT MANAGERS</legend>
            {PROJECT_MANAGERS.map((person) => (
              <label key={person.id}>
                <input
                  type="checkbox"
                  checked={managerIds.includes(person.id)}
                  onChange={(event) =>
                    setManagerIds((current) =>
                      event.target.checked
                        ? [...new Set([...current, person.id])]
                        : current.filter((id) => id !== person.id),
                    )
                  }
                />
                <span>{person.name}</span>
              </label>
            ))}
          </fieldset>
          <label>
            <span>Target start *</span>
            <input
              className="text-input"
              type="date"
              value={form.targetStart}
              onChange={(e) => update("targetStart", e.target.value)}
              onInput={(e) =>
                update("targetStart", (e.target as HTMLInputElement).value)
              }
            />
          </label>
          <label>
            <span>Replacement cost value</span>
            <input
              className="text-input"
              inputMode="decimal"
              value={form.replacementCost}
              onChange={(e) => update("replacementCost", e.target.value)}
            />
          </label>
          <label>
            <span>Actual cash value</span>
            <input
              className="text-input"
              inputMode="decimal"
              value={form.actualCashValue}
              onChange={(e) => update("actualCashValue", e.target.value)}
            />
          </label>
        </div>
        {error && <p className="form-error">{error}</p>}
        <div className="modal-actions">
          <button
            type="button"
            className={confirmDelete ? "danger confirm" : "danger"}
            onClick={remove}
            disabled={busy}
          >
            {confirmDelete
              ? "Click again to permanently delete"
              : "Delete project"}
          </button>
          <div>
            <button type="button" className="secondary" onClick={onClose}>
              Cancel
            </button>
            <button className="primary" disabled={busy}>
              {busy ? "Saving…" : "Save changes"}
            </button>
          </div>
        </div>
        {confirmDelete && (
          <p className="delete-note">
            This removes the project and all of its generated tasks. This cannot
            be undone.
          </p>
        )}
      </form>
    </div>
  );
}

function ProjectImport({
  onCreated,
  flash,
}: {
  onCreated: (project: ApiProject, tasks: ApiTask[]) => void;
  flash: (message: string) => void;
}) {
  const [form, setForm] = useState({
    jobNumber: "",
    claimNumber: "",
    carrier: "",
    name: "",
    address: "",
    lossType: "Not specified",
    targetStart: "",
    replacementCost: "",
    actualCashValue: "",
    superintendentId: "",
    projectManagers: [] as string[],
  });
  const [fileName, setFileName] = useState("");
  const [estimateFile, setEstimateFile] = useState<File | null>(null);
  const [items, setItems] = useState<ImportItem[]>([]);
  const [measurements, setMeasurements] = useState<EstimateMeasurements>({});
  const [reconciliation, setReconciliation] = useState<Reconciliation | null>(
    null,
  );
  const [reviewAcknowledged, setReviewAcknowledged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const setField = (field: string, value: string) =>
    setForm((current) => ({ ...current, [field]: value }));
  const importFile = async (file?: File) => {
    if (!file) return;
    setBusy(true);
    setError("");
    setFileName(file.name);
    setEstimateFile(file);
    setItems([]);
    setMeasurements({});
    setReconciliation(null);
    setReviewAcknowledged(false);
    try {
      if (file.name.toLowerCase().endsWith(".csv")) {
        const csvItems = parseCsv(await file.text());
        if (!csvItems.length)
          throw new Error("No scope rows were recognized in that CSV.");
        if (csvItems.length > 1000)
          throw new Error(
            "This estimate has more than 1,000 scope items. Contact support so we can process it safely.",
          );
        setItems(csvItems);
      } else {
        const parsed = await parseXactimatePdf(file);
        if (!parsed.items.length)
          throw new Error(
            "No Xactimate scope rows were recognized in this PDF. Confirm this is the original searchable Xactimate estimate rather than a scanned image.",
          );
        if (parsed.items.length > 1000)
          throw new Error(
            "This estimate has more than 1,000 scope items. Contact support so we can process it safely.",
          );
        setItems(parsed.items);
        setMeasurements(parsed.measurements);
        setReconciliation(parsed.reconciliation);
        setForm((current) => ({
          ...current,
          claimNumber: current.claimNumber || parsed.meta.claimNumber,
          carrier: current.carrier || parsed.meta.carrier,
          name: current.name || parsed.meta.name,
          address: current.address || parsed.meta.address,
          lossType: parsed.meta.lossType || "Not specified",
          targetStart: current.targetStart,
          replacementCost: parsed.meta.replacementCost
            ? String(parsed.meta.replacementCost)
            : current.replacementCost,
          actualCashValue: parsed.meta.actualCashValue
            ? String(parsed.meta.actualCashValue)
            : current.actualCashValue,
        }));
      }
      flash("Estimate processed and ready for review");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "We could not read that estimate. Try the original Xactimate PDF or a CSV export.",
      );
    } finally {
      setBusy(false);
    }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError("");
    if (!form.name || !form.address || !form.targetStart) {
      setError("Complete the project name, address, and target start date.");
      return;
    }
    if (fileName && !items.length) {
      setError(
        "This estimate has not been read successfully. Upload a supported PDF or CSV before creating the project.",
      );
      return;
    }
    if (
      reconciliation &&
      Math.abs(
        reconciliation.replacementCost -
          items.reduce((sum, item) => sum + item.total, 0),
      ) > 1 &&
      !reviewAcknowledged
    ) {
      setError(
        "Review and acknowledge the budget difference before creating the project.",
      );
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/rpms", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          project: {
            ...form,
            replacementCost: Number(form.replacementCost) || undefined,
            actualCashValue: Number(form.actualCashValue) || undefined,
            measurements,
          },
          items,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to create project");
      let documentWarning = false;
      let createdProject = data.project;
      let createdTasks = data.tasks || [];
      if (estimateFile) {
        try {
          const documentBody = new FormData();
          documentBody.append("projectId", data.project.id);
          documentBody.append("category", "Estimate");
          documentBody.append("title", `${data.project.name} Estimate`);
          documentBody.append("file", estimateFile);
          const documentResponse = await fetch("/api/documents", {
            method: "POST",
            body: documentBody,
          });
          const documentData = await documentResponse.json();
          if (!documentResponse.ok)
            throw new Error(documentData.error || "Unable to store estimate");
          const scopeResponse = await fetch("/api/scope-imports", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              projectId: data.project.id,
              documentId: documentData.document.id,
              importType: "Estimate",
              items,
              replacementCost:
                Number(form.replacementCost) ||
                items.reduce((sum, item) => sum + item.total, 0),
              actualCashValue: Number(form.actualCashValue) || undefined,
              measurements,
            }),
          });
          const scopeData = await scopeResponse.json();
          if (!scopeResponse.ok)
            throw new Error(scopeData.error || "Unable to link estimate scope");
          createdProject = scopeData.project;
          createdTasks = scopeData.tasks || createdTasks;
        } catch {
          documentWarning = true;
        }
      }
      onCreated(createdProject, createdTasks);
      flash(
        documentWarning
          ? `${data.project.name} created; add the estimate again in Documents to link automatic updates`
          : `${data.project.name} created with ${createdTasks.length} scope items, trade schedule, and 70% production budget`,
      );
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Unable to create project",
      );
    } finally {
      setBusy(false);
    }
  };
  const total = items.reduce((sum, item) => sum + item.total, 0);
  const difference = reconciliation
    ? Math.round((reconciliation.replacementCost - total) * 100) / 100
    : 0;
  const measurementLabels: { [key: string]: string } = {
    wallsSf: "Walls SF",
    ceilingSf: "Ceiling SF",
    wallsAndCeilingSf: "Walls + ceiling SF",
    floorSf: "Floor SF",
    flooringSy: "Flooring SY",
    floorPerimeterLf: "Floor perimeter LF",
    ceilingPerimeterLf: "Ceiling perimeter LF",
    interiorWallSf: "Interior wall SF",
    exteriorWallSf: "Exterior wall SF",
    exteriorPerimeterLf: "Exterior perimeter LF",
    roofSurfaceSf: "Roof surface SF",
    roofSquares: "Roof squares",
  };
  return (
    <>
      <PageTitle
        eyebrow="Project intake"
        title="Add an estimate and project"
        copy="Import an Xactimate estimate to automatically create scope, trade milestones, a sequenced schedule, and a 70% production budget."
      />
      <div className="intake-steps">
        <span className="active">
          <b>1</b>Project details
        </span>
        <i />
        <span className={fileName ? "active" : ""}>
          <b>2</b>Estimate import
        </span>
        <i />
        <span className={items.length ? "active" : ""}>
          <b>3</b>Review & create
        </span>
      </div>
      <form className="intake-layout" onSubmit={submit}>
        <div className="intake-main">
          <article className="panel intake-card">
            <div className="section-heading">
              <span>1</span>
              <div>
                <h2>Project details</h2>
                <p>
                  Information and ownership that synchronize with the Current
                  Job List.
                </p>
              </div>
            </div>
            <div className="intake-form-grid">
              <label>
                <span>Job number</span>
                <input
                  className="text-input"
                  value={form.jobNumber}
                  onChange={(e) => setField("jobNumber", e.target.value)}
                  placeholder="Example: 26-1047"
                />
              </label>
              <label>
                <span>Claim number</span>
                <input
                  className="text-input"
                  value={form.claimNumber}
                  onChange={(e) => setField("claimNumber", e.target.value)}
                  placeholder="Insurance claim number"
                />
              </label>
              <label>
                <span>Insurance carrier / payment</span>
                <input
                  className="text-input"
                  value={form.carrier}
                  onChange={(e) => setField("carrier", e.target.value)}
                  placeholder="Carrier name or Self-Pay"
                />
              </label>
              <label>
                <span>Project name *</span>
                <input
                  className="text-input"
                  value={form.name}
                  onChange={(e) => setField("name", e.target.value)}
                  placeholder="Smith Residence"
                />
              </label>
              <label>
                <span>Type of loss</span>
                <select
                  className="text-input"
                  value={form.lossType}
                  onChange={(e) => setField("lossType", e.target.value)}
                >
                  <option>Not specified</option>
                  <option>Water non-weather</option>
                  <option>Water weather</option>
                  <option>Fire</option>
                  <option>Smoke</option>
                  <option>Wind</option>
                  <option>Other</option>
                </select>
              </label>
              <label className="full">
                <span>Property address *</span>
                <input
                  className="text-input"
                  value={form.address}
                  onChange={(e) => setField("address", e.target.value)}
                  placeholder="Street, city, state, ZIP"
                />
              </label>
              <label>
                <span>Assigned superintendent</span>
                <select
                  className="text-input"
                  value={form.superintendentId}
                  onChange={(e) => setField("superintendentId", e.target.value)}
                >
                  <option value="">Unassigned</option>
                  {SUPERINTENDENTS.map((person) => (
                    <option key={person.id} value={person.id}>
                      {person.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Target start *</span>
                <input
                  className="text-input"
                  type="date"
                  value={form.targetStart}
                  onChange={(e) => setField("targetStart", e.target.value)}
                  onInput={(e) =>
                    setField(
                      "targetStart",
                      (e.target as HTMLInputElement).value,
                    )
                  }
                />
              </label>
              <fieldset className="project-manager-picker full">
                <legend>PROJECT MANAGERS</legend>
                {PROJECT_MANAGERS.map((person) => (
                  <label key={person.id}>
                    <input
                      type="checkbox"
                      checked={form.projectManagers.includes(person.id)}
                      onChange={(event) =>
                        setForm((current) => ({
                          ...current,
                          projectManagers: event.target.checked
                            ? [
                                ...new Set([
                                  ...current.projectManagers,
                                  person.id,
                                ]),
                              ]
                            : current.projectManagers.filter(
                                (id) => id !== person.id,
                              ),
                        }))
                      }
                    />
                    <span>{person.name}</span>
                  </label>
                ))}
              </fieldset>
              <label>
                <span>Replacement cost value</span>
                <input
                  className="text-input"
                  inputMode="decimal"
                  value={form.replacementCost}
                  onChange={(e) => setField("replacementCost", e.target.value)}
                  placeholder="Auto-filled from estimate"
                />
              </label>
            </div>
          </article>
          <article className="panel intake-card">
            <div className="section-heading">
              <span>2</span>
              <div>
                <h2>Import Xactimate estimate</h2>
                <p>
                  Upload the original searchable PDF or a CSV export. RPM
                  reconstructs rows from the document layout and converts them
                  into project tasks.
                </p>
              </div>
            </div>
            <label
              className={fileName ? "estimate-drop loaded" : "estimate-drop"}
            >
              <input
                type="file"
                accept=".pdf,.csv,text/csv,application/pdf"
                onChange={(event) => importFile(event.target.files?.[0])}
              />
              <span>
                {busy
                  ? "…"
                  : fileName && items.length
                    ? "✓"
                    : fileName
                      ? "!"
                      : "⇧"}
              </span>
              <strong>{busy ? "Reading estimate…" : fileName}</strong>
              <b>
                {fileName
                  ? `${items.length} line items found · Choose another file`
                  : "Drop estimate here or choose a file"}
              </b>
              <small>
                Searchable Xactimate PDF or CSV · up to 1,000 line items
              </small>
            </label>
          </article>
          <article className="panel intake-card">
            <div className="section-heading">
              <span>3</span>
              <div>
                <h2>Review imported scope</h2>
                <p>
                  Confirm measurements, scope rows, and budget reconciliation
                  before creating the project.
                </p>
              </div>
            </div>
            {items.length ? (
              <>
                <div className="import-summary">
                  <div>
                    <small>LINE ITEMS</small>
                    <strong>{items.length}</strong>
                  </div>
                  <div>
                    <small>SCOPE VALUE</small>
                    <strong>{money(total)}</strong>
                  </div>
                  <div>
                    <small>ESTIMATE RCV</small>
                    <strong>
                      {money(Number(form.replacementCost) || total)}
                    </strong>
                  </div>
                </div>
                {reconciliation && (
                  <div
                    className={
                      Math.abs(difference) <= 1
                        ? "reconcile-banner matched"
                        : "reconcile-banner review"
                    }
                  >
                    <span>{Math.abs(difference) <= 1 ? "✓" : "!"}</span>
                    <div>
                      <strong>
                        {Math.abs(difference) <= 1
                          ? "Estimate reconciled"
                          : "Budget difference needs review"}
                      </strong>
                      <p>
                        {Math.abs(difference) <= 1
                          ? "Imported scope rows match the estimate replacement cost."
                          : `Estimate RCV is ${money(Math.abs(difference))} ${difference > 0 ? "above" : "below"} the imported scope${reconciliation.additionalCharges ? ` and includes ${money(reconciliation.additionalCharges)} in listed additional charges` : ""}.`}
                      </p>
                    </div>
                    {Math.abs(difference) > 1 && (
                      <label>
                        <input
                          type="checkbox"
                          checked={reviewAcknowledged}
                          onChange={(event) =>
                            setReviewAcknowledged(event.target.checked)
                          }
                        />
                        I reviewed this difference
                      </label>
                    )}
                  </div>
                )}
                {Object.keys(measurements).length > 0 && (
                  <div className="measurement-block">
                    <div>
                      <h3>Imported measurements</h3>
                      <p>Read from the Xactimate Grand Total Areas page.</p>
                    </div>
                    <div className="measurement-grid">
                      {Object.entries(measurements).map(([key, value]) => (
                        <div key={key}>
                          <small>{measurementLabels[key] || key}</small>
                          <strong>
                            {value.toLocaleString("en-US", {
                              maximumFractionDigits: 2,
                            })}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <div className="import-table">
                  <div className="import-row import-head">
                    <span>AREA / TRADE</span>
                    <span>DESCRIPTION</span>
                    <span>RCV</span>
                    <span />
                  </div>
                  {items.slice(0, 10).map((item, index) => (
                    <div
                      className="import-row"
                      key={`${item.sourceLineItem}-${index}`}
                    >
                      <span>
                        <strong>{item.room}</strong>
                        <small>
                          {item.trade} · #{item.sourceLineItem} ·{" "}
                          {item.quantity.toLocaleString()} {item.unit}
                        </small>
                      </span>
                      <span>{item.description}</span>
                      <span>{money(item.total)}</span>
                      <button
                        type="button"
                        aria-label="Remove line item"
                        onClick={() => {
                          setItems((current) =>
                            current.filter(
                              (_, itemIndex) => itemIndex !== index,
                            ),
                          );
                          setReviewAcknowledged(false);
                        }}
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
                {items.length > 10 && (
                  <p className="more-items">
                    Plus {items.length - 10} additional line items that will be
                    added to the project register.
                  </p>
                )}
              </>
            ) : (
              <div
                className={
                  fileName ? "empty-review import-failed" : "empty-review"
                }
              >
                <span>{fileName ? "!" : "▤"}</span>
                <strong>
                  {fileName
                    ? "No scope rows recognized"
                    : "No estimate imported yet"}
                </strong>
                <p>
                  {fileName
                    ? "This project cannot be created from the estimate until the import succeeds."
                    : "You can still create the project now and add an estimate later."}
                </p>
              </div>
            )}
          </article>
        </div>
        <aside className="intake-side">
          <article className="panel intake-summary">
            <div className="panel-title">
              <h2>Ready to create?</h2>
              <span className={items.length ? "tag orange" : "tag draft"}>
                {items.length
                  ? "ESTIMATE READY"
                  : fileName
                    ? "IMPORT ERROR"
                    : "PROJECT ONLY"}
              </span>
            </div>
            <dl>
              <div>
                <dt>Project</dt>
                <dd>{form.name || "Not entered"}</dd>
              </div>
              <div>
                <dt>Start</dt>
                <dd>
                  {form.targetStart
                    ? new Date(
                        form.targetStart + "T12:00:00",
                      ).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })
                    : "Not set"}
                </dd>
              </div>
              <div>
                <dt>Scope items</dt>
                <dd>{items.length}</dd>
              </div>
              <div>
                <dt>Measurements</dt>
                <dd>{Object.keys(measurements).length}</dd>
              </div>
              <div>
                <dt>Value</dt>
                <dd>{money(Number(form.replacementCost) || total)}</dd>
              </div>
            </dl>
            {error && <p className="form-error">{error}</p>}
            <button
              className="primary wide"
              disabled={
                busy ||
                (!!fileName && !items.length) ||
                (!!reconciliation &&
                  Math.abs(difference) > 1 &&
                  !reviewAcknowledged)
              }
            >
              {busy ? "Working…" : "Create project & tasks"}
            </button>
            <p className="intake-note">
              RPM will generate the three-week Gantt look-ahead in the approved
              reconstruction order and leave assignments open for operations.
            </p>
          </article>
        </aside>
      </form>
    </>
  );
}

function DailyReport({
  flash,
  setScreen,
  projects,
  initialProjectId,
  onSubmitted,
}: {
  flash: (message: string) => void;
  setScreen: (screen: Screen) => void;
  projects: ApiProject[];
  initialProjectId: string;
  onSubmitted: (projectId: string) => void;
}) {
  const today = () => {
    const date = new Date();
    date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
    return date.toISOString().slice(0, 10);
  };
  const [projectId, setProjectId] = useState(
    initialProjectId || projects[0]?.id || "",
  );
  const [reportDate, setReportDate] = useState(today);
  const [crew, setCrew] = useState(0);
  const [safety, setSafety] = useState(true);
  const [workPerformed, setWorkPerformed] = useState("");
  const [deliveries, setDeliveries] = useState("");
  const [issues, setIssues] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const resolvedProjectId = projects.some((project) => project.id === projectId)
    ? projectId
    : projects[0]?.id || "";
  const project = projects.find((item) => item.id === resolvedProjectId);
  const choosePhotos = (selection: FileList | null) => {
    const selected = Array.from(selection || []);
    setPhotos(selected.slice(0, 20));
    setError(
      selected.length > 20 ? "Only the first 20 photos were selected." : "",
    );
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!resolvedProjectId) {
      setError("Choose the job this daily report belongs to.");
      return;
    }
    setBusy(true);
    setError("");
    setStatus("Saving report…");
    try {
      const response = await fetch("/api/daily-reports", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          projectId: resolvedProjectId,
          reportDate,
          weather: "",
          temperature: "",
          crewCount: crew,
          workPerformed,
          deliveries,
          issues,
          safetyClear: safety,
        }),
      });
      const data = await response.json();
      if (!response.ok)
        throw new Error(data.error || "Unable to submit daily report");
      const failed: string[] = [];
      let cursor = 0;
      let complete = 0;
      const worker = async () => {
        while (true) {
          const index = cursor++;
          if (index >= photos.length) return;
          const source = photos[index];
          try {
            const prepared = await prepareDocumentUpload(source);
            const body = new FormData();
            body.append("reportId", data.report.id);
            body.append("photo", prepared.file);
            const photoResponse = await fetch("/api/daily-reports", {
              method: "POST",
              body,
            });
            const photoData = await photoResponse.json();
            if (!photoResponse.ok)
              throw new Error(photoData.error || "Photo upload failed");
          } catch {
            failed.push(source.name);
          } finally {
            complete += 1;
            setStatus(`Uploading photos ${complete} of ${photos.length}…`);
          }
        }
      };
      await Promise.all(
        Array.from({ length: Math.min(3, photos.length) }, () => worker()),
      );
      flash(
        failed.length
          ? `Daily report saved · ${failed.length} photo${failed.length === 1 ? "" : "s"} could not upload`
          : `Daily report submitted to ${project?.name || "project"}`,
      );
      onSubmitted(resolvedProjectId);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Unable to submit daily report",
      );
      setBusy(false);
      setStatus("");
    }
  };
  return (
    <>
      <PageTitle
        eyebrow="Field reporting"
        title="New daily report"
        copy={`${project?.name || "Choose a project"} · ${new Date(reportDate + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}`}
        action={
          <button
            className="secondary"
            onClick={() => setScreen("superintendent")}
          >
            Cancel
          </button>
        }
      />
      <form className="report-layout" onSubmit={submit}>
        <div className="report-main">
          <article className="form-section">
            <div className="form-number">1</div>
            <div className="form-body">
              <h2>Job, date & crew</h2>
              <p>
                Choose the job first so this report is filed in the correct
                project record.
              </p>
              <div className="daily-project-grid">
                <label>
                  <span>JOB / PROJECT *</span>
                  <select
                    className="text-input"
                    value={resolvedProjectId}
                    onChange={(event) => setProjectId(event.target.value)}
                  >
                    <option value="">Choose a project</option>
                    {projects.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} · {item.address}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>REPORT DATE *</span>
                  <input
                    className="text-input"
                    type="date"
                    value={reportDate}
                    onChange={(event) => setReportDate(event.target.value)}
                  />
                </label>
              </div>
              <label className="field-label">Total crew on site</label>
              <div className="stepper">
                <button
                  type="button"
                  onClick={() => setCrew(Math.max(0, crew - 1))}
                >
                  −
                </button>
                <strong>{crew}</strong>
                <button type="button" onClick={() => setCrew(crew + 1)}>
                  +
                </button>
              </div>
            </div>
          </article>
          <article className="form-section">
            <div className="form-number">2</div>
            <div className="form-body">
              <h2>Work performed</h2>
              <p>Summarize progress by trade or project area.</p>
              <label className="field-label">Today’s work</label>
              <textarea
                value={workPerformed}
                onChange={(event) => setWorkPerformed(event.target.value)}
                placeholder="Example: Verified existing flooring quantities and photographed site conditions…"
              />
              <label className="field-label">Deliveries received</label>
              <textarea
                className="short"
                value={deliveries}
                onChange={(event) => setDeliveries(event.target.value)}
                placeholder="List materials, quantities, vendor and condition…"
              />
            </div>
          </article>
          <article className="form-section">
            <div className="form-number">3</div>
            <div className="form-body">
              <h2>Issues & documentation</h2>
              <p>Capture blockers and attach up to 20 site photos.</p>
              <label className="field-label">
                Issues, delays or homeowner decisions
              </label>
              <textarea
                className="short"
                value={issues}
                onChange={(event) => setIssues(event.target.value)}
                placeholder="Describe any issue and the action needed…"
              />
              <label className="upload-box">
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={(event) => {
                    choosePhotos(event.target.files);
                    event.target.value = "";
                  }}
                />
                <span>＋</span>
                <strong>
                  {photos.length
                    ? `${photos.length} photo${photos.length === 1 ? "" : "s"} selected`
                    : "Add site photos"}
                </strong>
                <small>
                  {photos.length
                    ? photos
                        .slice(0, 3)
                        .map((photo) => photo.name)
                        .join(" · ") +
                      (photos.length > 3 ? ` · +${photos.length - 3} more` : "")
                    : "Tap to use your camera or choose files · large photos are optimized"}
                </small>
              </label>
              <button
                type="button"
                className={safety ? "safety-toggle active" : "safety-toggle"}
                onClick={() => setSafety(!safety)}
              >
                <span>{safety ? "✓" : ""}</span>
                <div>
                  <strong>No safety incidents today</strong>
                  <small>
                    Turn this off to flag an incident or safety concern.
                  </small>
                </div>
              </button>
            </div>
          </article>
        </div>
        <aside className="report-side">
          <article className="panel report-summary">
            <div className="panel-title">
              <h2>Report summary</h2>
              <span className="tag draft">DRAFT</span>
            </div>
            <dl>
              <div>
                <dt>Project</dt>
                <dd>{project?.name || "Not selected"}</dd>
              </div>
              <div>
                <dt>Date</dt>
                <dd>
                  {new Date(reportDate + "T12:00:00").toLocaleDateString(
                    "en-US",
                    { month: "short", day: "numeric", year: "numeric" },
                  )}
                </dd>
              </div>
              <div>
                <dt>Crew</dt>
                <dd>{crew}</dd>
              </div>
              <div>
                <dt>Photos</dt>
                <dd>{photos.length}</dd>
              </div>
              <div>
                <dt>Safety</dt>
                <dd>{safety ? "No incidents" : "Review needed"}</dd>
              </div>
            </dl>
            {error && <p className="form-error">{error}</p>}
            <button
              className="primary wide"
              disabled={busy || !resolvedProjectId}
            >
              {busy ? status : "Submit daily report"}
            </button>
            <button
              type="button"
              className="secondary wide"
              onClick={() =>
                flash("Draft remains on this screen until submitted")
              }
            >
              Keep as draft
            </button>
            <p>
              Submitting files this report and its photos directly inside the
              selected project.
            </p>
          </article>
        </aside>
      </form>
    </>
  );
}

export default function Home() {
  const [screen, setScreen] = useState<Screen>("dashboard");
  const [toast, setToast] = useState("");
  const [accessError, setAccessError] = useState("");
  const [invitationStatus, setInvitationStatus] = useState<{
    message: string;
    error: boolean;
  } | null>(null);
  const [liveTasks, setLiveTasks] = useState<ApiTask[]>([]);
  const [projects, setProjects] = useState<ApiProject[]>([]);
  const [user, setUser] = useState<ApiUser>();
  const [activeProjectId, setActiveProjectId] = useState("");
  const [editingProject, setEditingProject] = useState<{
    project: ApiProject;
    deleteMode: boolean;
  } | null>(null);
  const [projectOpenTab, setProjectOpenTab] =
    useState<ProjectTab>("milestones");
  const [jobsRefreshKey, setJobsRefreshKey] = useState(0);
  const flash = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2200);
  };
  const refreshProjects = useCallback(async () => {
    const response = await fetch("/api/rpms");
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to load projects");
    setProjects(data.projects || []);
    setUser(data.user);
    setActiveProjectId((current) =>
      data.projects?.some((project: ApiProject) => project.id === current)
        ? current
        : data.project?.id || "",
    );
  }, []);
  useEffect(() => {
    const initialize = async () => {
      try {
        const invitationToken = new URLSearchParams(window.location.search).get(
          "invite",
        );
        if (invitationToken) {
          setInvitationStatus({
            message:
              "Verifying the invitation against your approved work email…",
            error: false,
          });
          const invitationResponse = await fetch("/api/user-invitations", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "accept", token: invitationToken }),
          });
          const invitationData = await invitationResponse.json();
          if (!invitationResponse.ok)
            throw Object.assign(
              new Error(invitationData.error || "Unable to accept invitation"),
              { status: invitationResponse.status, invitation: true },
            );
          window.history.replaceState({}, "", window.location.pathname);
        }
        const response = await fetch("/api/rpms");
        const data = await response.json();
        if (!response.ok)
          throw Object.assign(
            new Error(data.error || "Unable to load projects"),
            { status: response.status },
          );
        setAccessError("");
        setLiveTasks(data.tasks || []);
        setProjects(data.projects || []);
        setUser(data.user);
        setActiveProjectId(data.project?.id || "");
        if (invitationToken) {
          setScreen("dashboard");
          setInvitationStatus(null);
          flash(
            `Welcome to RPM, ${data.user?.displayName || "your dashboard is ready"}`,
          );
        }
      } catch (reason) {
        const error = reason as Error & {
          status?: number;
          invitation?: boolean;
        };
        if (error.invitation)
          setInvitationStatus({ message: error.message, error: true });
        else if (error.status === 403) setAccessError(error.message);
        else if (error.status !== 401)
          flash(error.message || "Unable to load projects");
      }
    };
    void initialize();
  }, []);
  const created = (project: ApiProject, tasks: ApiTask[]) => {
    setProjects((current) => [
      project,
      ...current.filter((item) => item.id !== project.id),
    ]);
    setActiveProjectId(project.id);
    setLiveTasks(tasks);
    setJobsRefreshKey((value) => value + 1);
    setScreen("dashboard");
  };
  const openProject = async (
    id: string,
    initialTab: ProjectTab = "milestones",
  ) => {
    setActiveProjectId(id);
    setProjectOpenTab(initialTab);
    setLiveTasks([]);
    setScreen("project");
    try {
      const response = await fetch(
        `/api/rpms?projectId=${encodeURIComponent(id)}`,
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to open project");
      setLiveTasks(data.tasks || []);
    } catch (reason) {
      flash(
        reason instanceof Error ? reason.message : "Unable to open project",
      );
    }
  };
  const selectLookaheadProject = async (id: string) => {
    const response = await fetch(
      `/api/rpms?projectId=${encodeURIComponent(id)}`,
    );
    const data = await response.json();
    if (!response.ok)
      throw new Error(data.error || "Unable to load project schedule");
    setActiveProjectId(id);
    setLiveTasks(data.tasks || []);
  };
  const manageProject = (project: ApiProject, deleteMode = false) =>
    setEditingProject({ project, deleteMode });
  const startDailyReport = (projectId?: string) => {
    if (projectId) setActiveProjectId(projectId);
    setScreen("daily");
  };
  const navigateFromHank = async (target: HankTarget) => {
    if (target.screen === "project" && target.projectId) {
      await openProject(target.projectId, target.tab || "milestones");
      return;
    }
    if (target.screen === "lookahead" && target.projectId) {
      try {
        await selectLookaheadProject(target.projectId);
        setScreen("lookahead");
      } catch (reason) {
        flash(
          reason instanceof Error
            ? reason.message
            : "Unable to open the project look-ahead",
        );
      }
      return;
    }
    if (target.screen === "daily" && target.projectId) {
      startDailyReport(target.projectId);
      return;
    }
    setScreen(target.screen);
  };
  const savedProject = (project: ApiProject) => {
    setProjects((current) =>
      current.map((item) => (item.id === project.id ? project : item)),
    );
    setJobsRefreshKey((value) => value + 1);
    setEditingProject(null);
    flash("Project and Current Job List updated");
  };
  const scopeUpdated = (project: ApiProject, tasks: ApiTask[]) => {
    setProjects((current) =>
      current.map((item) => (item.id === project.id ? project : item)),
    );
    setActiveProjectId(project.id);
    setLiveTasks(tasks);
  };
  const deletedProject = async (id: string) => {
    const remaining = projects.filter((project) => project.id !== id);
    setProjects(remaining);
    setEditingProject(null);
    flash("Project deleted");
    if (activeProjectId === id) {
      const next = remaining[0];
      setActiveProjectId(next?.id || "");
      setLiveTasks([]);
      if (next) await openProject(next.id);
      else setScreen("dashboard");
    }
  };
  const activeProject =
    projects.find((project) => project.id === activeProjectId) || projects[0];
  const content =
    screen === "dashboard" ? (
      <Dashboard
        setScreen={setScreen}
        projects={projects}
        onOpen={openProject}
        onManage={manageProject}
        flash={flash}
        onProjectsChanged={refreshProjects}
        refreshKey={jobsRefreshKey}
      />
    ) : screen === "my-projects" ? (
      <MyProjects
        user={user}
        projects={projects}
        onOpen={openProject}
        onManage={manageProject}
      />
    ) : screen === "statistics" ? (
      <Statistics flash={flash} />
    ) : screen === "schedule-board" ? (
      <ScheduleBoard onOpenProject={(id) => void openProject(id)} />
    ) : screen === "design-studio" && DESIGN_STUDIO_ENABLED ? (
      <DesignStudio projects={projects} flash={flash} />
    ) : screen === "ar" ? (
      <AgingRevenue flash={flash} />
    ) : screen === "users" ? (
      <UserManagement flash={flash} />
    ) : screen === "import" ? (
      <ProjectImport onCreated={created} flash={flash} />
    ) : screen === "superintendent" ? (
      <Superintendent projects={projects} onOpen={openProject} />
    ) : screen === "lookahead" ? (
      <Lookahead
        project={activeProject}
        projects={projects}
        tasks={liveTasks}
        onProjectSelect={selectLookaheadProject}
        onTasksUpdated={setLiveTasks}
        flash={flash}
      />
    ) : screen === "mitigation" ? (
      <CheckoutPlaceholder
        title="Mitigation"
        copy="Reserved for a future mitigation equipment and material checkout workflow."
        icon="◧"
      />
    ) : screen === "tool-checkout" ? (
      <CheckoutPlaceholder
        title="Tool Check Out"
        copy="Reserved for a future company tool checkout and accountability workflow."
        icon="⌑"
      />
    ) : screen === "project" ? (
      <Project
        key={`${activeProject?.id || "none"}-${projectOpenTab}`}
        flash={flash}
        project={activeProject}
        tasks={liveTasks}
        onManage={manageProject}
        onStartReport={startDailyReport}
        onTasksUpdated={setLiveTasks}
        onScopeUpdated={scopeUpdated}
        initialTab={projectOpenTab}
      />
    ) : (
      <DailyReport
        flash={flash}
        setScreen={setScreen}
        projects={projects}
        initialProjectId={activeProject?.id || ""}
        onSubmitted={(projectId) => openProject(projectId, "reports")}
      />
    );
  if (invitationStatus)
    return (
      <InvitationStatus
        message={invitationStatus.message}
        error={invitationStatus.error}
      />
    );
  if (accessError) return <AccessBlocked message={accessError} />;
  if (screen === "login")
    return <Login onEnter={() => setScreen("dashboard")} />;
  return (
    <>
      <Shell
        screen={screen}
        setScreen={setScreen}
        toast={toast}
        projectName={
          screen === "project" && activeProject
            ? projectDisplayName(activeProject)
            : undefined
        }
        projects={projects}
        onOpenProject={openProject}
        activeProjectId={activeProject?.id}
        onHankNavigate={(target) => void navigateFromHank(target)}
        user={user}
      >
        {content}
      </Shell>
      {editingProject && (
        <ProjectManager
          key={`${editingProject.project.id}-${editingProject.deleteMode}`}
          project={editingProject.project}
          initialDelete={editingProject.deleteMode}
          onClose={() => setEditingProject(null)}
          onSaved={savedProject}
          onDeleted={deletedProject}
        />
      )}
    </>
  );
}
