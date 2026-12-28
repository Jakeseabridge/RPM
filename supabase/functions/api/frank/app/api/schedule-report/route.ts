import { asc, eq } from "drizzle-orm";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { getDb } from "../../../db/index.ts";
import { tasks } from "../../../db/schema.ts";
import {
  drawRhinoReportLogo,
  embedRhinoReportLogo,
} from "../../../lib/pdf-brand.ts";
import { projectManagerNames } from "../../../lib/project-managers.ts";
import { requireProjectAccess } from "../../../lib/server-auth.ts";
import { superintendentName } from "../../../lib/superintendents.ts";

const ORANGE = rgb(246 / 255, 139 / 255, 51 / 255);
const CHARCOAL = rgb(61 / 255, 61 / 255, 63 / 255);
const MUTED = rgb(0.46, 0.46, 0.48);
const LINE = rgb(0.9, 0.89, 0.88);
const GREEN = rgb(0.22, 0.47, 0.34);
function money(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(value || 0);
}
function date(value: string) {
  return value
    ? new Date(`${value}T12:00:00`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "Not set";
}
function safe(value: unknown, max = 80) {
  return String(value ?? "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}
function addDays(value: string, days: number) {
  const result = new Date(`${value}T12:00:00`);
  result.setDate(result.getDate() + days);
  return result.toISOString().slice(0, 10);
}

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const projectId = url.searchParams.get("projectId") || "";
    const lookahead = url.searchParams.get("mode") === "lookahead";
    if (!projectId)
      return Response.json(
        { error: "Project id is required" },
        { status: 400 },
      );
    const access = await requireProjectAccess(projectId);
    if (access.error) return access.error;
    const project = access.project;
    const db = await getDb();
    const rows = await db
      .select()
      .from(tasks)
      .where(eq(tasks.projectId, projectId))
      .orderBy(asc(tasks.plannedStart), asc(tasks.id));
    const groups = Object.values(
      rows.reduce<
        Record<
          string,
          {
            trade: string;
            start: string;
            finish: string;
            items: number;
            value: number;
            complete: number;
            inProgress: number;
            assignedTo: string;
          }
        >
      >((result, item) => {
        const key = item.trade || "General Conditions";
        const group = result[key] || {
          trade: key,
          start: item.plannedStart,
          finish: item.plannedFinish,
          items: 0,
          value: 0,
          complete: 0,
          inProgress: 0,
          assignedTo: "",
        };
        group.items += 1;
        group.value += item.budget;
        if (item.plannedStart < group.start) group.start = item.plannedStart;
        if (item.plannedFinish > group.finish)
          group.finish = item.plannedFinish;
        if (item.status === "Complete") group.complete += 1;
        if (item.status === "In Progress") group.inProgress += 1;
        const assignedTo = (item.assignedTo || "").trim();
        if (assignedTo) {
          group.assignedTo = group.assignedTo
            ? group.assignedTo === assignedTo
              ? assignedTo
              : "Multiple crews"
            : assignedTo;
        }
        result[key] = group;
        return result;
      }, {}),
    ).sort(
      (a, b) =>
        a.start.localeCompare(b.start) || a.trade.localeCompare(b.trade),
    );
    const projectLabel = `${project.jobNumber ? `${project.jobNumber} - ` : ""}${project.name}`;
    const pdf = await PDFDocument.create();
    pdf.setTitle(
      `${safe(projectLabel)} ${lookahead ? "Three-Week Look-Ahead" : "Full Schedule"}`,
    );
    pdf.setAuthor("Rhino Project Management (RPM)");
    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const logo = await embedRhinoReportLogo(pdf);
    const generated = new Date().toLocaleString("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "America/Los_Angeles",
    });
    const projectDetails = `${safe(project.address, 38)} | Project Manager: ${safe(projectManagerNames(project.projectManagers), 28)} | Superintendent: ${safe(superintendentName(project.superintendentId), 24)}`;
    const totalComplete = groups.filter(
      (group) => group.complete === group.items,
    ).length;
    const totalInProgress = groups.filter(
      (group) =>
        group.complete !== group.items &&
        (group.complete > 0 || group.inProgress > 0),
    ).length;
    if (lookahead) {
      const requestedStart =
        url.searchParams.get("windowStart") ||
        groups[0]?.start ||
        project.targetStart;
      const windowStart = /^\d{4}-\d{2}-\d{2}$/.test(requestedStart)
        ? requestedStart
        : project.targetStart;
      const windowFinish = addDays(windowStart, 20);
      const excludeWeekends = url.searchParams.get("excludeWeekends") === "1";
      const visibleGroups = groups.filter(
        (group) => group.finish >= windowStart && group.start <= windowFinish,
      );
      const reportGroups = visibleGroups.length
        ? visibleGroups
        : groups.slice(0, 1);
      const calendarDays = Array.from({ length: 21 }, (_, index) =>
        addDays(windowStart, index),
      );
      const days = excludeWeekends
        ? calendarDays.filter((day) => {
            const value = new Date(`${day}T12:00:00`).getDay();
            return value !== 0 && value !== 6;
          })
        : calendarDays;
      const perPage = 12;
      for (
        let offset = 0;
        offset < Math.max(1, reportGroups.length);
        offset += perPage
      ) {
        const page = pdf.addPage([792, 612]);
        page.drawRectangle({
          x: 0,
          y: 540,
          width: 792,
          height: 72,
          color: CHARCOAL,
        });
        page.drawRectangle({
          x: 0,
          y: 540,
          width: 9,
          height: 72,
          color: ORANGE,
        });
        page.drawText("RHINO PROJECT MANAGEMENT (RPM)", {
          x: 30,
          y: 588,
          size: 8,
          font: bold,
          color: ORANGE,
        });
        page.drawText(`${safe(projectLabel, 52)} - THREE-WEEK LOOK-AHEAD`, {
          x: 30,
          y: 563,
          size: 17,
          font: bold,
          color: rgb(1, 1, 1),
        });
        page.drawText(projectDetails, {
          x: 30,
          y: 548,
          size: 7,
          font: regular,
          color: rgb(0.82, 0.82, 0.82),
        });
        page.drawText(`Generated ${generated} PT`, {
          x: 585,
          y: 548,
          size: 6.5,
          font: regular,
          color: rgb(0.75, 0.75, 0.75),
        });
        drawRhinoReportLogo(page, logo);
        if (offset === 0) {
          const cards = [
            ["VISIBLE WINDOW", `${date(windowStart)} - ${date(windowFinish)}`],
            ["VISIBLE TRADES", String(visibleGroups.length)],
            [
              "COMPLETED",
              String(
                visibleGroups.filter((group) => group.complete === group.items)
                  .length,
              ),
            ],
            [
              "IN PROGRESS",
              String(
                visibleGroups.filter(
                  (group) =>
                    group.complete !== group.items &&
                    (group.complete > 0 || group.inProgress > 0),
                ).length,
              ),
            ],
          ];
          cards.forEach((card, index) => {
            const x = 30 + index * 184;
            page.drawRectangle({
              x,
              y: 490,
              width: 170,
              height: 38,
              color: rgb(0.975, 0.97, 0.96),
              borderColor: LINE,
              borderWidth: 0.6,
            });
            page.drawText(card[0], {
              x: x + 9,
              y: 514,
              size: 6,
              font: bold,
              color: MUTED,
            });
            page.drawText(card[1], {
              x: x + 9,
              y: 498,
              size: index === 0 ? 8 : 14,
              font: bold,
              color: index === 2 ? GREEN : CHARCOAL,
            });
          });
        }
        const chartTop = offset === 0 ? 456 : 515;
        const tradeWidth = 125;
        const datesWidth = 92;
        const assignedWidth = 105;
        const chartX = 30 + tradeWidth + datesWidth + assignedWidth;
        const chartWidth = 414;
        const cellWidth = chartWidth / days.length;
        page.drawRectangle({
          x: 30,
          y: chartTop - 5,
          width: 736,
          height: 32,
          color: rgb(0.95, 0.945, 0.935),
        });
        page.drawText("TRADE / STATUS", {
          x: 36,
          y: chartTop + 6,
          size: 6,
          font: bold,
          color: MUTED,
        });
        page.drawText("PLANNED DATES", {
          x: 30 + tradeWidth + 6,
          y: chartTop + 6,
          size: 6,
          font: bold,
          color: MUTED,
        });
        page.drawText("WHO IS DOING THE WORK", {
          x: 30 + tradeWidth + datesWidth + 6,
          y: chartTop + 6,
          size: 5.5,
          font: bold,
          color: MUTED,
        });
        days.forEach((day, index) => {
          const current = new Date(`${day}T12:00:00`);
          if (current.getDay() === 0 || current.getDay() === 6)
            page.drawRectangle({
              x: chartX + index * cellWidth,
              y: 40,
              width: cellWidth,
              height: chartTop + 22,
              color: rgb(0.965, 0.955, 0.945),
            });
          page.drawLine({
            start: { x: chartX + index * cellWidth, y: 40 },
            end: { x: chartX + index * cellWidth, y: chartTop + 27 },
            thickness: 0.35,
            color: LINE,
          });
          page.drawText(
            current
              .toLocaleDateString("en-US", { weekday: "narrow" })
              .toUpperCase(),
            {
              x: chartX + index * cellWidth + Math.max(4, cellWidth * 0.35),
              y: chartTop + 14,
              size: 5,
              font: bold,
              color: MUTED,
            },
          );
          page.drawText(String(current.getDate()), {
            x: chartX + index * cellWidth + Math.max(4, cellWidth * 0.28),
            y: chartTop + 3,
            size: 7,
            font: bold,
            color: CHARCOAL,
          });
        });
        reportGroups.slice(offset, offset + perPage).forEach((group, index) => {
          const y = chartTop - 37 - index * 34;
          const complete = group.complete === group.items;
          const active =
            !complete && (group.complete > 0 || group.inProgress > 0);
          const status = complete
            ? "Complete"
            : active
              ? "In Progress"
              : "Not Started";
          page.drawLine({
            start: { x: 30, y: y - 8 },
            end: { x: 766, y: y - 8 },
            thickness: 0.5,
            color: LINE,
          });
          page.drawText(safe(group.trade, 23), {
            x: 36,
            y: y + 5,
            size: 8,
            font: bold,
            color: CHARCOAL,
          });
          page.drawText(`${status} | ${group.complete}/${group.items} items`, {
            x: 36,
            y: y - 5,
            size: 5.5,
            font: regular,
            color: complete ? GREEN : active ? ORANGE : MUTED,
          });
          page.drawText(`${date(group.start)} -`, {
            x: 30 + tradeWidth + 6,
            y: y + 4,
            size: 6.5,
            font: regular,
            color: CHARCOAL,
          });
          page.drawText(date(group.finish), {
            x: 30 + tradeWidth + 6,
            y: y - 6,
            size: 6.5,
            font: regular,
            color: CHARCOAL,
          });
          page.drawText(safe(group.assignedTo || "Unassigned", 24), {
            x: 30 + tradeWidth + datesWidth + 6,
            y: y,
            size: 6.2,
            font: regular,
            color: CHARCOAL,
          });
          const first = days.findIndex((day) => day >= group.start),
            reverse = [...days]
              .reverse()
              .findIndex((day) => day <= group.finish),
            start = Math.max(0, first),
            finish = reverse < 0 ? -1 : days.length - 1 - reverse;
          if (
            group.finish >= days[0] &&
            group.start <= days.at(-1)! &&
            finish >= start
          ) {
            const barX = chartX + start * cellWidth + 2;
            const barWidth = Math.max(5, (finish - start + 1) * cellWidth - 4);
            page.drawRectangle({
              x: barX,
              y: y - 4,
              width: barWidth,
              height: 15,
              color: complete ? GREEN : active ? ORANGE : CHARCOAL,
            });
            if (barWidth > 42)
              page.drawText(safe(group.trade, 14), {
                x: barX + 5,
                y: y + 1,
                size: 5.5,
                font: bold,
                color: rgb(1, 1, 1),
              });
          }
        });
        page.drawText(
          `Rhino Restores | ${excludeWeekends ? "Working-days" : "Calendar"} three-week plan`,
          { x: 30, y: 18, size: 6.5, font: regular, color: MUTED },
        );
        page.drawText(`Page ${pdf.getPageCount()}`, {
          x: 720,
          y: 18,
          size: 6.5,
          font: regular,
          color: MUTED,
        });
      }
      const bytes = await pdf.save();
      const fileName = `${
        safe(projectLabel, 60)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .replace(/^-|-$/g, "") || "project"
      }-three-week-look-ahead.pdf`;
      return new Response(bytes, {
        headers: {
          "content-type": "application/pdf",
          "content-disposition": `attachment; filename="${fileName}"`,
          "cache-control": "private, no-store",
        },
      });
    }
    for (let offset = 0; offset < Math.max(1, groups.length); offset += 16) {
      const page = pdf.addPage([792, 612]);
      page.drawRectangle({
        x: 0,
        y: 540,
        width: 792,
        height: 72,
        color: CHARCOAL,
      });
      page.drawRectangle({ x: 0, y: 540, width: 9, height: 72, color: ORANGE });
      page.drawText("RHINO PROJECT MANAGEMENT (RPM)", {
        x: 30,
        y: 588,
        size: 8,
        font: bold,
        color: ORANGE,
      });
      page.drawText(`${safe(projectLabel, 55)} - FULL TRADE SCHEDULE`, {
        x: 30,
        y: 563,
        size: 18,
        font: bold,
        color: rgb(1, 1, 1),
      });
      page.drawText(projectDetails, {
        x: 30,
        y: 548,
        size: 7,
        font: regular,
        color: rgb(0.82, 0.82, 0.82),
      });
      page.drawText(`Generated ${generated} PT`, {
        x: 585,
        y: 548,
        size: 6.5,
        font: regular,
        color: rgb(0.75, 0.75, 0.75),
      });
      drawRhinoReportLogo(page, logo);
      if (offset === 0) {
        const cards = [
          [
            `PROJECT WINDOW`,
            `${date(groups[0]?.start || project.targetStart)} - ${date(groups.at(-1)?.finish || project.targetStart)}`,
          ],
          [`TRADE PHASES`, String(groups.length)],
          [`COMPLETED`, String(totalComplete)],
          [`IN PROGRESS`, String(totalInProgress)],
          [`REMAINING`, String(groups.length - totalComplete)],
        ];
        cards.forEach((card, index) => {
          const x = 30 + index * 146;
          page.drawRectangle({
            x,
            y: 490,
            width: 134,
            height: 38,
            color: rgb(0.975, 0.97, 0.96),
            borderColor: LINE,
            borderWidth: 0.6,
          });
          page.drawText(card[0], {
            x: x + 9,
            y: 514,
            size: 6,
            font: bold,
            color: MUTED,
          });
          page.drawText(card[1], {
            x: x + 9,
            y: 498,
            size: index === 0 ? 8 : 14,
            font: bold,
            color: index === 2 ? GREEN : CHARCOAL,
          });
        });
      }
      const tableTop = offset === 0 ? 462 : 515;
      const headers = [
        "#",
        "TRADE / ITEM",
        "PLANNED DATES",
        "WHO",
        "SCOPE",
        "RCV",
        "STATUS",
        "REMAINING",
      ];
      const widths = [26, 140, 130, 105, 52, 90, 90, 103];
      let headerX = 30;
      page.drawRectangle({
        x: 30,
        y: tableTop - 4,
        width: 736,
        height: 25,
        color: rgb(0.95, 0.945, 0.935),
      });
      headers.forEach((header, index) => {
        page.drawText(header, {
          x: headerX + 5,
          y: tableTop + 5,
          size: 6,
          font: bold,
          color: MUTED,
        });
        headerX += widths[index];
      });
      groups.slice(offset, offset + 16).forEach((group, index) => {
        const y = tableTop - 31 - index * 27;
        const complete = group.complete === group.items;
        const active =
          !complete && (group.complete > 0 || group.inProgress > 0);
        const status = complete
          ? "Complete"
          : active
            ? "In Progress"
            : "Not Started";
        const values = [
          String(offset + index + 1),
          group.trade,
          `${date(group.start)} - ${date(group.finish)}`,
          group.assignedTo || "Unassigned",
          `${group.items} items`,
          money(group.value),
          status,
          String(group.items - group.complete),
        ];
        let x = 30;
        page.drawLine({
          start: { x: 30, y: y - 7 },
          end: { x: 766, y: y - 7 },
          thickness: 0.5,
          color: LINE,
        });
        values.forEach((value, col) => {
          page.drawText(safe(value, col === 1 ? 25 : col === 3 ? 22 : 32), {
            x: x + 5,
            y,
            size: 7.5,
            font: col === 1 || col === 6 ? bold : regular,
            color:
              col === 6
                ? complete
                  ? GREEN
                  : active
                    ? ORANGE
                    : CHARCOAL
                : CHARCOAL,
          });
          x += widths[col];
        });
      });
      page.drawText("Rhino Restores | Estimate-driven production schedule", {
        x: 30,
        y: 18,
        size: 6.5,
        font: regular,
        color: MUTED,
      });
      page.drawText(`Page ${pdf.getPageCount()}`, {
        x: 720,
        y: 18,
        size: 6.5,
        font: regular,
        color: MUTED,
      });
    }
    const bytes = await pdf.save();
    const fileName = `${
      safe(projectLabel, 60)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "project"
    }-full-schedule.pdf`;
    return new Response(bytes, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${fileName}"`,
        "cache-control": "private, no-store",
      },
    });
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to generate schedule PDF",
      },
      { status: 500 },
    );
  }
}
