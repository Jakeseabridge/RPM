"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type DragEvent,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  addBusinessDays,
  addWeeks,
  eachDayOfInterval,
  format,
  isSameDay,
  isWeekend,
  parseISO,
  startOfWeek,
} from "date-fns";
import {
  BriefcaseBusiness,
  Camera,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  CirclePlus,
  GripVertical,
  ListChecks,
  LoaderCircle,
  MapPin,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Search,
  ScanLine,
  Trash2,
  Users,
  UserRound,
  X,
} from "lucide-react";
import { Toaster, toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";

type Crew = { id: string; name: string; trade: string; sortOrder: number };
type Assignment = {
  id: string;
  jobNumber: string;
  customer: string;
  trade: string;
  crewId: string | null;
  startDate: string | null;
  duration: number;
  scheduler: string;
  color: string;
  notes: string;
};
type DirectoryJob = { id: string; jobNumber: string; customerName: string; address: string; projectId?: string; source?: "rpm" | "board" };
type BoardData = { crews: Crew[]; assignments: Assignment[]; jobs: DirectoryJob[] };
type ScannedAssignment = { id: string; crewName: string; startDate: string; jobNumber: string; trade: string; duration: number; scheduler: string; confidence: number; notes: string; enabled: boolean };
type ScanResult = { dateRangeStart: string; dateRangeEnd: string; assignments: ScannedAssignment[]; warnings: string[] };

const tradeStyles: Record<string, { bg: string; ink: string; dot: string }> = {
  FRM: { bg: "#fff1e7", ink: "#a94613", dot: "#f36b21" },
  DRY: { bg: "#f4edff", ink: "#673ca4", dot: "#8b5cc7" },
  PNT: { bg: "#e8f2ff", ink: "#245f9b", dot: "#3d82c4" },
  FNC: { bg: "#e7f7f1", ink: "#196c56", dot: "#27a078" },
  STUCCO: { bg: "#fff6dc", ink: "#8a6313", dot: "#d69c19" },
  PLM: { bg: "#e9f7fb", ink: "#17657d", dot: "#2f9eba" },
  CON: { bg: "#f1f2f4", ink: "#515963", dot: "#7c858f" },
  HCI: { bg: "#ffecef", ink: "#9a3346", dot: "#d14f67" },
  OTHER: { bg: "#eef1f5", ink: "#414a56", dot: "#7a8592" },
  APR: { bg: "#eef1f5", ink: "#414a56", dot: "#7a8592" },
  CLN: { bg: "#eef1f5", ink: "#414a56", dot: "#7a8592" },
  DMO: { bg: "#eef1f5", ink: "#414a56", dot: "#7a8592" },
  LAB: { bg: "#eef1f5", ink: "#414a56", dot: "#7a8592" },
};

const schedulerStyles: Record<string, { ink: string; bg: string }> = {
  Bob: { ink: "#d62828", bg: "#fff0f0" },
  Joe: { ink: "#111111", bg: "#f2f2f2" },
  Sergio: { ink: "#14532d", bg: "#edf7f0" },
  Jake: { ink: "#2563eb", bg: "#eef4ff" },
  Alice: { ink: "#db2777", bg: "#fff0f7" },
  Edgar: { ink: "#f97316", bg: "#fff4e9" },
  Jose: { ink: "#7f1d1d", bg: "#faeeee" },
  Tina: { ink: "#78b51b", bg: "#f3fbe8" },
};

const emptyForm = {
  jobNumber: "",
  customer: "",
  trade: "PNT",
  duration: "1",
  scheduler: "Jake",
  notes: "",
  crewId: "",
  startDate: "",
};
type JobForm = typeof emptyForm;

const cleanDate = (date: Date) => format(date, "yyyy-MM-dd");

function getWorkDays(anchor: Date, weeks: 2 | 4) {
  const monday = startOfWeek(anchor, { weekStartsOn: 1 });
  return eachDayOfInterval({ start: monday, end: addWeeks(monday, weeks) })
    .filter((day) => !isWeekend(day))
    .slice(0, weeks * 5);
}

function includesDate(assignment: Assignment, date: Date) {
  if (!assignment.startDate || !assignment.crewId) return false;
  const start = parseISO(assignment.startDate);
  const end = addBusinessDays(start, Math.max(0, assignment.duration - 1));
  return date >= start && date <= end && !isWeekend(date);
}

async function boardRequest(url: string, init?: RequestInit) {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error ?? "The board could not be updated.");
  return payload;
}

export default function ScheduleBoard({ onOpenProject }: { onOpenProject?: (id: string) => void }) {
  const [board, setBoard] = useState<BoardData>({ crews: [], assignments: [], jobs: [] });
  const [activeTab, setActiveTab] = useState<"schedule" | "jobs">("schedule");
  const [loading, setLoading] = useState(true);
  const [anchor, setAnchor] = useState(() => new Date());
  const [viewWeeks, setViewWeeks] = useState<2 | 4>(2);
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editing, setEditing] = useState<Assignment | null>(null);
  const [jobDialogOpen, setJobDialogOpen] = useState(false);
  const [crewDialogOpen, setCrewDialogOpen] = useState(false);
  const [directoryDialogOpen, setDirectoryDialogOpen] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [directoryEditing, setDirectoryEditing] = useState<DirectoryJob | null>(null);
  const [directoryForm, setDirectoryForm] = useState({ jobNumber: "", customerName: "", address: "" });
  const [infoJobNumber, setInfoJobNumber] = useState<string | null>(null);
  const [jobForm, setJobForm] = useState<JobForm>(emptyForm);
  const [crewName, setCrewName] = useState("");
  const [saving, setSaving] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [scanResult, setScanResult] = useState<ScanResult | null>(null);
  const [replaceRange, setReplaceRange] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [applyingImport, setApplyingImport] = useState(false);

  const days = useMemo(() => getWorkDays(anchor, viewWeeks), [anchor, viewWeeks]);
  const compactBoard = true;
  const fourWeekBoard = viewWeeks === 4;
  const selected = board.assignments.find((item) => item.id === selectedId) ?? null;
  const filteredAssignments = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return board.assignments;
    return board.assignments.filter((item) =>
      [item.jobNumber, item.customer, item.trade].some((value) =>
        value.toLowerCase().includes(term),
      ),
    );
  }, [board.assignments, search]);
  const filteredJobs = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return board.jobs;
    return board.jobs.filter((job) => [job.jobNumber, job.customerName, job.address].some((value) => value.toLowerCase().includes(term)));
  }, [board.jobs, search]);
  const infoJob = board.jobs.find((job) => job.jobNumber.trim().toLowerCase() === infoJobNumber?.trim().toLowerCase()) ?? null;

  const loadBoard = useCallback(async () => {
    try {
      const data = (await boardRequest("/api/schedule-board")) as BoardData;
      setBoard(data);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not load the board.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadBoard(), 0);
    return () => window.clearTimeout(timer);
  }, [loadBoard]);

  const moveAssignment = useCallback(async (id: string, crewId: string | null, startDate: string | null) => {
    const before = board.assignments;
    setBoard((current) => ({
      ...current,
      assignments: current.assignments.map((item) =>
        item.id === id ? { ...item, crewId, startDate } : item,
      ),
    }));
    setSelectedId(null);
    try {
      await boardRequest("/api/schedule-board", {
        method: "PATCH",
        body: JSON.stringify({ kind: "assignment", id, crewId, startDate }),
      });
      toast.success(crewId ? "Job moved" : "Job returned to the deck");
    } catch (error) {
      setBoard((current) => ({ ...current, assignments: before }));
      toast.error(error instanceof Error ? error.message : "Move failed.");
    }
  }, [board.assignments]);

  const reorderCrew = useCallback(async (sourceId: string, targetId: string) => {
    if (sourceId === targetId) return;
    const before = board.crews;
    const source = before.find((crew) => crew.id === sourceId);
    if (!source) return;
    const withoutSource = before.filter((crew) => crew.id !== sourceId);
    const targetIndex = withoutSource.findIndex((crew) => crew.id === targetId);
    if (targetIndex < 0) return;
    const reordered = [...withoutSource];
    reordered.splice(targetIndex, 0, source);
    const numbered = reordered.map((crew, sortOrder) => ({ ...crew, sortOrder }));
    setBoard((current) => ({ ...current, crews: numbered }));
    try {
      await boardRequest("/api/schedule-board", {
        method: "PATCH",
        body: JSON.stringify({ kind: "crew-order", ids: numbered.map((crew) => crew.id) }),
      });
      toast.success("Crew order updated");
    } catch (error) {
      setBoard((current) => ({ ...current, crews: before }));
      toast.error(error instanceof Error ? error.message : "Could not reorder the crew list.");
    }
  }, [board.crews]);

  useEffect(() => {
    const context = (document as Document & {
      modelContext?: { registerTool: (tool: Record<string, unknown>, options?: { signal?: AbortSignal }) => void | Promise<void> };
    }).modelContext;
    if (!context?.registerTool) return;
    const lifecycle = new AbortController();

    void Promise.resolve(context.registerTool({
      name: "list_schedule_board",
      title: "Read schedule board",
      description: "Read the current Rhino crew schedule and unscheduled job deck.",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      annotations: { readOnlyHint: true, untrustedContentHint: false },
      execute: async () => ({ crews: board.crews, assignments: board.assignments }),
    }, { signal: lifecycle.signal })).catch(() => undefined);

    void Promise.resolve(context.registerTool({
      name: "move_schedule_job",
      title: "Move scheduled job",
      description: "Move a job card to a crew and work date, or return it to the job deck.",
      inputSchema: {
        type: "object",
        properties: {
          assignmentId: { type: "string" },
          crewId: { type: ["string", "null"] },
          startDate: { type: ["string", "null"], description: "YYYY-MM-DD" },
        },
        required: ["assignmentId", "crewId", "startDate"],
        additionalProperties: false,
      },
      annotations: { readOnlyHint: false, untrustedContentHint: false },
      execute: async (input: unknown) => {
        const values = input as { assignmentId?: string; crewId?: string | null; startDate?: string | null };
        if (!values.assignmentId || !board.assignments.some((item) => item.id === values.assignmentId)) throw new Error("Unknown assignmentId");
        if (values.crewId && !board.crews.some((crew) => crew.id === values.crewId)) throw new Error("Unknown crewId");
        await moveAssignment(values.assignmentId, values.crewId ?? null, values.startDate ?? null);
        return { status: "moved", assignmentId: values.assignmentId };
      },
    }, { signal: lifecycle.signal })).catch(() => undefined);

    return () => lifecycle.abort();
  }, [board.assignments, board.crews, moveAssignment]);

  function drop(event: DragEvent, crewId: string | null, date: string | null) {
    event.preventDefault();
    const id = event.dataTransfer.getData("application/rhino-assignment");
    if (id) void moveAssignment(id, crewId, date);
  }

  function openCell(crewId: string, date: string) {
    if (selectedId) {
      void moveAssignment(selectedId, crewId, date);
      return;
    }
    setJobForm({ ...emptyForm, crewId, startDate: date });
    setJobDialogOpen(true);
  }

  async function addJob(event: FormEvent) {
    event.preventDefault();
    if (!jobForm.jobNumber.trim()) return;
    setSaving(true);
    try {
      const payload = await boardRequest("/api/schedule-board", {
        method: "POST",
        body: JSON.stringify({
          kind: "assignment",
          ...jobForm,
          crewId: jobForm.crewId || null,
          startDate: jobForm.startDate || null,
          duration: Number(jobForm.duration),
        }),
      });
      setBoard((current) => ({
        ...current,
        assignments: [...current.assignments, payload.assignment],
        jobs: current.jobs.some((job) => job.jobNumber.toLowerCase() === jobForm.jobNumber.trim().toLowerCase())
          ? current.jobs
          : [...current.jobs, payload.job],
      }));
      setJobForm(emptyForm);
      setJobDialogOpen(false);
      toast.success("Job added to the board");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add the job.");
    } finally {
      setSaving(false);
    }
  }

  async function addCrew(event: FormEvent) {
    event.preventDefault();
    if (!crewName.trim()) return;
    setSaving(true);
    try {
      const payload = await boardRequest("/api/schedule-board", {
        method: "POST",
        body: JSON.stringify({ kind: "crew", name: crewName }),
      });
      setBoard((current) => ({ ...current, crews: [...current.crews, payload.crew] }));
      setCrewName("");
      setCrewDialogOpen(false);
      toast.success("Crew member added");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add the crew member.");
    } finally {
      setSaving(false);
    }
  }

  function openDirectoryJob(job?: DirectoryJob, jobNumber = "") {
    setDirectoryEditing(job ?? null);
    setDirectoryForm(job ? { jobNumber: job.jobNumber, customerName: job.customerName, address: job.address } : { jobNumber, customerName: "", address: "" });
    setDirectoryDialogOpen(true);
  }

  async function saveDirectoryJob(event: FormEvent) {
    event.preventDefault();
    if (!directoryForm.jobNumber.trim()) return;
    setSaving(true);
    try {
      const payload = await boardRequest("/api/schedule-board", {
        method: directoryEditing ? "PATCH" : "POST",
        body: JSON.stringify({ kind: "directory-job", id: directoryEditing?.id, ...directoryForm }),
      });
      setBoard((current) => ({
        ...current,
        jobs: directoryEditing
          ? current.jobs.map((job) => job.id === directoryEditing.id ? payload.job : job)
          : [...current.jobs.filter((job) => job.jobNumber.toLowerCase() !== payload.job.jobNumber.toLowerCase()), payload.job].sort((a, b) => a.jobNumber.localeCompare(b.jobNumber, undefined, { numeric: true })),
      }));
      setDirectoryDialogOpen(false);
      setDirectoryEditing(null);
      toast.success(directoryEditing ? "Customer information updated" : "Job added to the directory");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save customer information.");
    } finally { setSaving(false); }
  }

  async function deleteDirectoryJob() {
    if (!directoryEditing || directoryEditing.id.startsWith("pending-")) return;
    setSaving(true);
    try {
      await boardRequest(`/api/schedule-board?kind=directory-job&id=${encodeURIComponent(directoryEditing.id)}`, { method: "DELETE" });
      setBoard((current) => ({ ...current, jobs: current.jobs.filter((job) => job.id !== directoryEditing.id) }));
      setDirectoryDialogOpen(false);
      setDirectoryEditing(null);
      toast.success("Job removed from the directory");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove the job.");
    } finally { setSaving(false); }
  }

  function printSchedule() {
    setExportDialogOpen(false);
    const previousTitle = document.title;
    document.title = `Rhino Schedule ${format(days[0], "MMM d")} - ${format(days[days.length - 1], "MMM d yyyy")}`;
    window.addEventListener("afterprint", () => { document.title = previousTitle; }, { once: true });
    window.setTimeout(() => window.print(), 180);
  }

  async function downloadSchedulePdf() {
    setExportDialogOpen(false);
    setExportingPdf(true);
    try {
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())));
      const schedule = document.querySelector<HTMLElement>(".schedule-section");
      if (!schedule) throw new Error("The schedule could not be prepared.");

      const [{ default: html2canvas }, { PDFDocument }] = await Promise.all([
        import("html2canvas"),
        import("pdf-lib"),
      ]);
      const canvas = await html2canvas(schedule, {
        backgroundColor: "#ffffff",
        scale: 2,
        useCORS: true,
        logging: false,
        windowWidth: Math.max(schedule.scrollWidth, 1180),
        windowHeight: Math.max(schedule.scrollHeight, 760),
        onclone: (clonedDocument) => clonedDocument.documentElement.classList.add("pdf-exporting"),
      });

      const imageBytes = await new Promise<ArrayBuffer>((resolve, reject) => {
        canvas.toBlob((blob) => {
          if (!blob) return reject(new Error("The schedule image could not be created."));
          blob.arrayBuffer().then(resolve, reject);
        }, "image/png");
      });
      const pdf = await PDFDocument.create();
      const page = pdf.addPage([792, 612]);
      const image = await pdf.embedPng(imageBytes);
      const margin = 10;
      const scale = Math.min((page.getWidth() - margin * 2) / image.width, (page.getHeight() - margin * 2) / image.height);
      const width = image.width * scale;
      const height = image.height * scale;
      page.drawImage(image, { x: (page.getWidth() - width) / 2, y: (page.getHeight() - height) / 2, width, height });

      const pdfBytes = await pdf.save();
      const blob = new Blob([pdfBytes], { type: "application/pdf" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `Rhino-Schedule-${format(days[0], "yyyy-MM-dd")}-to-${format(days[days.length - 1], "yyyy-MM-dd")}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      toast.success("Schedule PDF downloaded");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The PDF could not be created.");
    } finally {
      setExportingPdf(false);
    }
  }

  function resetPhotoImport() {
    setImportFile(null);
    setScanResult(null);
    setReplaceRange(false);
  }

  async function analyzeBoardPhoto() {
    if (!importFile) return;
    setScanning(true);
    try {
      const form = new FormData();
      form.append("image", importFile);
      const response = await fetch("/api/import-board", { method: "POST", body: form });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "The board photo could not be analyzed.");
      setScanResult(payload as ScanResult);
      toast.success(`${payload.assignments.length} schedule items detected`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The board photo could not be analyzed.");
    } finally { setScanning(false); }
  }

  function updateScannedAssignment(id: string, values: Partial<ScannedAssignment>) {
    setScanResult((current) => current ? { ...current, assignments: current.assignments.map((row) => row.id === id ? { ...row, ...values } : row) } : current);
  }

  async function applyBoardPhoto() {
    if (!scanResult) return;
    setApplyingImport(true);
    try {
      const response = await fetch("/api/import-board", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...scanResult, replaceRange }) });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error ?? "The detected schedule could not be imported.");
      await loadBoard();
      if (scanResult.dateRangeStart) setAnchor(parseISO(scanResult.dateRangeStart));
      setViewWeeks(2);
      setImportDialogOpen(false);
      resetPhotoImport();
      toast.success(`${payload.imported} schedule items added from the photo`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The detected schedule could not be imported.");
    } finally { setApplyingImport(false); }
  }

  async function updateJob(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    setSaving(true);
    try {
      const payload = await boardRequest("/api/schedule-board", {
        method: "PATCH",
        body: JSON.stringify({ kind: "assignment", ...editing }),
      });
      setBoard((current) => ({
        ...current,
        assignments: current.assignments.map((item) => item.id === editing.id ? payload.assignment : item),
      }));
      setEditing(null);
      toast.success("Job details updated");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the job.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteJob() {
    if (!editing) return;
    setSaving(true);
    try {
      await boardRequest(`/api/schedule-board?id=${encodeURIComponent(editing.id)}`, { method: "DELETE" });
      setBoard((current) => ({ ...current, assignments: current.assignments.filter((item) => item.id !== editing.id) }));
      setEditing(null);
      toast.success("Job removed");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove the job.");
    } finally {
      setSaving(false);
    }
  }

  const scheduledCount = board.assignments.filter((item) => item.crewId && item.startDate).length;
  const unscheduled = filteredAssignments.filter((item) => !item.crewId || !item.startDate);

  return (
    <main className="schedule-board-root min-h-screen bg-[#eef1f4] text-[#14202b]">
      <Toaster position="bottom-right" richColors />
      <header className="no-print border-b border-white/10 bg-[#101820] text-white shadow-[0_10px_30px_rgba(11,19,27,.16)]">
        <div className="flex min-h-20 items-center justify-between gap-5 px-5 py-4 lg:px-8">
          <div className="flex items-center gap-4">
            <img src="/rhino-restores-logo.png" alt="Rhino Restores" className="size-14 rounded-xl border-2 border-white/15 bg-white object-contain p-1 shadow-[0_8px_20px_rgba(243,107,33,.25)]" />
            <div>
              <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[.18em] text-[#f7a16f]">
                Rhino Restores <span className="text-white/25">/</span> Haggerty
              </div>
              <h1 className="text-xl font-black tracking-[-.025em] sm:text-2xl">Production Schedule Board</h1>
            </div>
          </div>
          <div className="hidden items-center gap-6 xl:flex">
            <Stat icon={<Users />} value={String(board.crews.length)} label="Crews" />
            <Stat icon={<BriefcaseBusiness />} value={String(scheduledCount)} label="Scheduled" />
            <Stat icon={<CalendarDays />} value={String(days.length)} label="Work days" />
          </div>
          <div className="flex items-center gap-2">
            {activeTab === "schedule" && <Button variant="outline" className="border-white/20 bg-white/5 text-white hover:bg-white/10 hover:text-white" onClick={() => setImportDialogOpen(true)}><Camera /> <span className="hidden lg:inline">Import board photo</span></Button>}
            {activeTab === "schedule" && <Button variant="outline" className="border-white/20 bg-white/5 text-white hover:bg-white/10 hover:text-white" onClick={() => setExportDialogOpen(true)}><Printer /> <span className="hidden sm:inline">Print / PDF</span></Button>}
            <Button variant="outline" className="border-white/20 bg-white/5 text-white hover:bg-white/10 hover:text-white" onClick={() => setCrewDialogOpen(true)}>
              <Users /> <span className="hidden sm:inline">Add crew</span>
            </Button>
            <Button className="bg-[#f36b21] text-white hover:bg-[#d95816]" onClick={() => activeTab === "schedule" ? setJobDialogOpen(true) : openDirectoryJob()}>
              <Plus /> {activeTab === "schedule" ? "Schedule job" : "Add customer"}
            </Button>
          </div>
        </div>
      </header>

      <section className="no-print border-b border-[#dce2e8] bg-white px-5 py-3 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex rounded-xl bg-[#edf1f4] p-1">
            <button onClick={() => setActiveTab("schedule")} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-black transition ${activeTab === "schedule" ? "bg-white text-[#172633] shadow-sm" : "text-[#6f7c88] hover:text-[#172633]"}`}><CalendarDays className="size-4" /> Schedule</button>
            <button onClick={() => setActiveTab("jobs")} className={`flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-black transition ${activeTab === "jobs" ? "bg-white text-[#172633] shadow-sm" : "text-[#6f7c88] hover:text-[#172633]"}`}><ListChecks className="size-4" /> Jobs</button>
          </div>
          {activeTab === "schedule" && <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" aria-label={`Previous ${viewWeeks} weeks`} onClick={() => setAnchor(addWeeks(anchor, -viewWeeks))}><ChevronLeft /></Button>
            <Button variant="outline" onClick={() => setAnchor(new Date())}>Today</Button>
            <Button variant="outline" size="icon" aria-label={`Next ${viewWeeks} weeks`} onClick={() => setAnchor(addWeeks(anchor, viewWeeks))}><ChevronRight /></Button>
            <div className="ml-2 hidden sm:block">
              <p className="text-[12px] font-bold uppercase tracking-[.14em] text-[#73808d]">{viewWeeks}-week section</p>
              <p className="font-bold text-[#1a2937]">{format(days[0], "MMM d")} – {format(days[days.length - 1], "MMM d, yyyy")}</p>
            </div>
            <div className="ml-2 flex rounded-lg border border-[#d8dee5] bg-[#f4f6f8] p-1" aria-label="Schedule window">
              <button onClick={() => setViewWeeks(2)} className={`rounded-md px-3 py-1.5 text-xs font-black transition ${viewWeeks === 2 ? "bg-white text-[#182733] shadow-sm" : "text-[#6f7c88]"}`}>2 weeks</button>
              <button onClick={() => setViewWeeks(4)} className={`rounded-md px-3 py-1.5 text-xs font-black transition ${viewWeeks === 4 ? "bg-white text-[#182733] shadow-sm" : "text-[#6f7c88]"}`}>4 weeks</button>
            </div>
          </div>}
          {activeTab === "schedule" && selected && (
            <div className="flex items-center gap-2 rounded-lg border border-[#f7c7aa] bg-[#fff5ee] px-3 py-2 text-sm font-semibold text-[#9d4315]">
              <Check className="size-4" /> #{selected.jobNumber} selected — choose a destination
              <button className="ml-1 rounded p-0.5 hover:bg-black/5" onClick={() => setSelectedId(null)} aria-label="Cancel move"><X className="size-4" /></button>
            </div>
          )}
          <label className="relative min-w-[240px] flex-1 sm:max-w-[330px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#788592]" />
            <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={activeTab === "schedule" ? "Search job number or customer" : "Search jobs, customers, or addresses"} className="h-10 border-[#d8dee5] bg-[#f8fafb] pl-9" />
          </label>
        </div>
      </section>

      {activeTab === "schedule" ? <section className="schedule-section p-3 sm:p-5 lg:p-6">
        <div className="print-board-header hidden items-center justify-between border-b-2 border-[#f36b21] pb-2">
          <div className="flex items-center gap-3"><img src="/rhino-restores-logo.png" alt="" className="size-14 object-contain" /><div><h1 className="text-xl font-black">Rhino Restores Production Schedule</h1><p className="text-sm font-bold text-[#596875]">{format(days[0], "MMM d")} – {format(days[days.length - 1], "MMM d, yyyy")}</p></div></div>
          <p className="text-sm font-black uppercase tracking-[.14em] text-[#f36b21]">{viewWeeks}-week schedule</p>
        </div>
        <div className="board-frame overflow-hidden rounded-2xl border border-[#d8dee5] bg-white shadow-[0_18px_50px_rgba(23,38,51,.08)]">
          <div className="board-scroll max-h-[calc(100vh-190px)] overflow-auto">
            <div className={`schedule-grid compact-grid ${fourWeekBoard ? "four-week-grid min-w-[1180px]" : "two-week-grid min-w-[1180px]"}`} style={{ gridTemplateColumns: fourWeekBoard ? "150px repeat(20, minmax(50px, 1fr))" : "170px repeat(10, minmax(98px, 1fr))" }}>
              <div className={`sticky left-0 top-0 z-40 flex items-end border-b border-r border-[#d8dee5] bg-[#f7f9fb] px-3 ${compactBoard ? "min-h-[52px] pb-2" : "min-h-[78px] pb-3"}`}>
                <div><p className="text-[11px] font-black uppercase tracking-[.16em] text-[#7a8793]">Crew roster</p><p className="text-sm font-bold text-[#243442]">Drag work to schedule</p></div>
              </div>
              {days.map((day) => (
                <div key={day.toISOString()} className={`sticky top-0 z-30 flex flex-col justify-end border-b border-r border-[#d8dee5] px-2 ${compactBoard ? "min-h-[52px] pb-1.5" : "min-h-[78px] pb-3"} ${isSameDay(day, new Date()) ? "bg-[#fff2e9]" : "bg-[#f7f9fb]"}`}>
                  <span className="text-[11px] font-black uppercase tracking-[.14em] text-[#74818d]">{format(day, "EEE")}</span>
                  <span className={`${fourWeekBoard ? "text-sm leading-4" : "text-lg leading-5"} font-black tracking-tight text-[#1d2b37]`}>{fourWeekBoard ? format(day, "MMM d") : format(day, "d")}</span>
                </div>
              ))}

              <div className={`sticky left-0 z-20 flex items-center border-b border-r border-[#d8dee5] bg-[#fffaf6] px-3 ${compactBoard ? "min-h-[52px]" : "min-h-[94px]"}`} onDragOver={(event) => event.preventDefault()} onDrop={(event) => drop(event, null, null)}>
                <div><div className="flex items-center gap-2 font-black text-[#9d4315]"><CirclePlus className="size-4" /> Job deck</div><p className="mt-1 text-xs font-medium text-[#8d796e]">Unscheduled work</p></div>
              </div>
              <div style={{ gridColumn: `span ${days.length} / span ${days.length}` }} className={`flex items-center gap-2 overflow-x-auto border-b border-[#d8dee5] bg-[#fffaf6] px-3 ${compactBoard ? "min-h-[52px]" : "min-h-[94px]"}`} onDragOver={(event) => event.preventDefault()} onDrop={(event) => drop(event, null, null)} onClick={() => selectedId && void moveAssignment(selectedId, null, null)}>
                {unscheduled.length ? unscheduled.map((item) => (
                  <JobCard key={item.id} item={item} dense={compactBoard} micro={fourWeekBoard} selected={selectedId === item.id} onOpenInfo={() => setInfoJobNumber(item.jobNumber)} onSelect={() => setSelectedId(item.id)} onEdit={() => setEditing(item)} />
                )) : <div className="flex items-center gap-2 text-sm font-semibold text-[#8b776d]"><Check className="size-4 text-[#27a078]" /> Everything is scheduled</div>}
              </div>

              {loading ? (
                <div style={{ gridColumn: `span ${days.length + 1} / span ${days.length + 1}` }} className="flex h-72 items-center justify-center text-sm font-semibold text-[#667481]">Loading schedule…</div>
              ) : board.crews.map((crew) => (
                <div key={crew.id} className="contents">
                  <div
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData("application/rhino-crew", crew.id);
                      event.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(event) => event.preventDefault()}
                    onDrop={(event) => {
                      event.preventDefault();
                      const sourceId = event.dataTransfer.getData("application/rhino-crew");
                      if (sourceId) void reorderCrew(sourceId, crew.id);
                    }}
                    className={`group sticky left-0 z-20 flex cursor-grab items-center border-b border-r border-[#d8dee5] bg-white active:cursor-grabbing ${compactBoard ? "h-[var(--crew-row-height)] min-h-[var(--crew-row-height)] px-2" : "min-h-[92px] px-3"}`}
                  >
                    <GripVertical className={`${compactBoard ? "mr-0.5 size-3" : "mr-1 size-4"} text-[#aab3bc]`} aria-hidden="true" />
                    <div className={`flex items-center justify-center rounded-full bg-[#e8edf2] font-black text-[#425261] ${compactBoard ? "size-6 text-[10px]" : "size-9 text-xs"}`}>{crew.name.split(" ").map((part) => part[0]).join("").slice(0, 2)}</div>
                    <div className={`${compactBoard ? "ml-2" : "ml-3"} min-w-0`}><p className={`truncate font-black text-[#1a2937] ${compactBoard ? "text-sm" : ""}`}>{crew.name}</p>{!compactBoard && <p className="text-[11px] font-bold uppercase tracking-[.12em] text-[#87929c]">{crew.trade || "Field crew"}</p>}</div>
                  </div>
                  {days.map((day) => {
                    const date = cleanDate(day);
                    const items = filteredAssignments.filter((item) => item.crewId === crew.id && includesDate(item, day));
                    return (
                      <div key={`${crew.id}-${date}`} className={`schedule-cell cursor-pointer border-b border-r border-[#dfe4e9] transition-colors hover:bg-[#f2f7fb] ${compactBoard ? "h-[var(--crew-row-height)] min-h-[var(--crew-row-height)] p-1" : "min-h-[92px] p-2"} ${isSameDay(day, new Date()) ? "bg-[#fffaf6]" : "bg-white"} ${selectedId ? "cursor-crosshair" : ""}`} onDragOver={(event) => event.preventDefault()} onDrop={(event) => drop(event, crew.id, date)} onClick={() => openCell(crew.id, date)}>
                        <div className={`flex flex-col ${compactBoard ? "gap-0.5" : "gap-1.5"}`}>{items.map((item) => <JobCard key={item.id} item={item} compact dense={compactBoard} micro={fourWeekBoard} selected={selectedId === item.id} onOpenInfo={() => setInfoJobNumber(item.jobNumber)} onSelect={() => setSelectedId(item.id)} onEdit={() => setEditing(item)} />)}</div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="no-print mt-3 flex flex-wrap items-center justify-between gap-3 px-1 text-xs font-semibold text-[#6d7985]">
          <div className="flex flex-wrap items-center gap-4">{Object.entries(schedulerStyles).map(([name, style]) => <span key={name} className="flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: style.ink }} />{name}</span>)}</div>
          <span>Click a number for customer details. Drag a card to move it.</span>
        </div>
      </section> : <section className="p-4 sm:p-6 lg:p-8">
        <div className="mx-auto max-w-6xl overflow-hidden rounded-2xl border border-[#d8dee5] bg-white shadow-[0_18px_50px_rgba(23,38,51,.08)]">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e1e6ea] px-5 py-5 sm:px-7">
            <div><p className="text-[11px] font-black uppercase tracking-[.16em] text-[#f36b21]">Customer directory</p><h2 className="mt-1 text-2xl font-black tracking-tight">Jobs</h2><p className="mt-1 text-sm text-[#71808d]">Add customer details once, then open them from any matching schedule card.</p></div>
            <Button className="bg-[#f36b21] text-white hover:bg-[#d95816]" onClick={() => openDirectoryJob()}><Plus /> Add job</Button>
          </div>
          <div className="grid grid-cols-[minmax(110px,.6fr)_minmax(180px,1fr)_minmax(260px,1.5fr)_56px] border-b border-[#dfe4e9] bg-[#f7f9fb] px-5 py-3 text-[11px] font-black uppercase tracking-[.14em] text-[#75828e] sm:px-7"><span>Job #</span><span>Customer</span><span>Address</span><span /></div>
          <div className="divide-y divide-[#e6eaee]">
            {filteredJobs.length ? filteredJobs.map((job) => (
              <button key={job.id} onClick={() => openDirectoryJob(job)} className="grid w-full grid-cols-[minmax(110px,.6fr)_minmax(180px,1fr)_minmax(260px,1.5fr)_56px] items-center px-5 py-4 text-left transition hover:bg-[#f8fafb] sm:px-7">
                <span className="font-black text-[#e35f1d]">#{job.jobNumber}</span>
                <span className={`font-bold ${job.customerName ? "text-[#233442]" : "text-[#a0a9b2]"}`}>{job.customerName || "Add customer"}</span>
                <span className={`truncate text-sm ${job.address ? "text-[#657380]" : "text-[#a0a9b2]"}`}>{job.address || "Add address"}</span>
                <span className="flex justify-end"><Pencil className="size-4 text-[#8a959f]" /></span>
              </button>
            )) : <div className="px-7 py-16 text-center text-sm font-semibold text-[#74818c]">No jobs match your search.</div>}
          </div>
        </div>
      </section>}

      <Dialog open={exportDialogOpen} onOpenChange={setExportDialogOpen}>
        <DialogContent className="no-print max-w-md">
          <DialogHeader>
            <DialogTitle>Print or save the schedule</DialogTitle>
            <DialogDescription>The current {viewWeeks}-week schedule is formatted to fit on one landscape page.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 py-2 sm:grid-cols-2">
            <button type="button" onClick={printSchedule} className="rounded-xl border border-[#d7dee5] bg-white p-4 text-left transition hover:border-[#f36b21] hover:bg-[#fff8f3]">
              <Printer className="mb-3 size-5 text-[#f36b21]" />
              <span className="block font-black text-[#182733]">Print</span>
              <span className="mt-1 block text-xs font-semibold leading-5 text-[#6f7c88]">Choose your office printer in the print window.</span>
            </button>
            <button type="button" disabled={exportingPdf} onClick={() => void downloadSchedulePdf()} className="rounded-xl border border-[#d7dee5] bg-white p-4 text-left transition hover:border-[#f36b21] hover:bg-[#fff8f3] disabled:cursor-wait disabled:opacity-60">
              {exportingPdf ? <LoaderCircle className="mb-3 size-5 animate-spin text-[#f36b21]" /> : <ListChecks className="mb-3 size-5 text-[#f36b21]" />}
              <span className="block font-black text-[#182733]">Save as PDF</span>
              <span className="mt-1 block text-xs font-semibold leading-5 text-[#6f7c88]">Download a one-page PDF directly to your computer.</span>
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={importDialogOpen} onOpenChange={(open) => { setImportDialogOpen(open); if (!open) resetPhotoImport(); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-5xl">
          <DialogHeader><DialogTitle className="flex items-center gap-2"><ScanLine className="size-5 text-[#f36b21]" /> Import a physical board photo</DialogTitle><DialogDescription>Upload a clear, straight-on photo. The AI will read it first; nothing changes until you review and approve the detected entries.</DialogDescription></DialogHeader>
          {!scanResult ? <div className="mt-5">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#cfd7de] bg-[#f8fafb] px-6 py-12 text-center transition hover:border-[#f36b21] hover:bg-[#fff9f5]">
              <Camera className="size-9 text-[#f36b21]" />
              <span className="mt-3 text-base font-black text-[#223340]">Choose a board photo</span>
              <span className="mt-1 text-sm text-[#6f7d89]">JPG, PNG, or WebP · 10 MB maximum</span>
              <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => setImportFile(event.target.files?.[0] ?? null)} />
            </label>
            {importFile && <div className="mt-4 flex items-center justify-between rounded-xl border border-[#dbe1e6] bg-white px-4 py-3"><div><p className="font-black text-[#263744]">{importFile.name}</p><p className="text-xs font-semibold text-[#7b8792]">{(importFile.size / 1024 / 1024).toFixed(1)} MB</p></div><Check className="size-5 text-[#25936d]" /></div>}
            <DialogFooter className="mt-6"><Button variant="outline" onClick={() => setImportDialogOpen(false)}>Cancel</Button><Button className="bg-[#f36b21] text-white hover:bg-[#d95816]" disabled={!importFile || scanning} onClick={() => void analyzeBoardPhoto()}>{scanning ? <><LoaderCircle className="animate-spin" /> Reading board…</> : <><ScanLine /> Read photo</>}</Button></DialogFooter>
          </div> : <div className="mt-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#dce3e8] bg-[#f7f9fb] px-4 py-3"><div><p className="font-black text-[#223340]">{scanResult.assignments.length} entries detected</p><p className="text-sm text-[#6e7c88]">{scanResult.dateRangeStart || "Unknown date"} through {scanResult.dateRangeEnd || "unknown date"}</p></div><Button variant="outline" onClick={resetPhotoImport}>Choose another photo</Button></div>
            {scanResult.warnings.length > 0 && <div className="mt-3 rounded-xl border border-[#f0d2ab] bg-[#fff8eb] p-4"><p className="text-sm font-black text-[#875715]">Please double-check</p><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[#765d37]">{scanResult.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></div>}
            <div className="mt-4 overflow-x-auto rounded-xl border border-[#dce2e7]"><table className="w-full min-w-[900px] text-sm"><thead className="bg-[#172633] text-left text-xs uppercase tracking-wide text-white"><tr><th className="p-3">Use</th><th className="p-3">Crew</th><th className="p-3">Start</th><th className="p-3">Job #</th><th className="p-3">Trade</th><th className="p-3">Days</th><th className="p-3">Scheduled by</th><th className="p-3">Confidence</th></tr></thead><tbody className="divide-y divide-[#e3e8ec]">{scanResult.assignments.map((row) => <tr key={row.id} className={row.enabled ? "bg-white" : "bg-[#f6f7f8] opacity-60"}><td className="p-2 text-center"><input type="checkbox" checked={row.enabled} onChange={(event) => updateScannedAssignment(row.id, { enabled: event.target.checked })} className="size-4 accent-[#f36b21]" /></td><td className="p-2"><NativeSelect className="w-36" value={row.crewName} onChange={(event) => updateScannedAssignment(row.id, { crewName: event.target.value })}>{board.crews.map((crew) => <NativeSelectOption key={crew.id} value={crew.name}>{crew.name}</NativeSelectOption>)}</NativeSelect></td><td className="p-2"><Input type="date" className="w-36" value={row.startDate} onChange={(event) => updateScannedAssignment(row.id, { startDate: event.target.value })} /></td><td className="p-2"><Input className="w-24 font-black" value={row.jobNumber} onChange={(event) => updateScannedAssignment(row.id, { jobNumber: event.target.value.replace(/\D/g, "") })} /></td><td className="p-2"><Input className="w-24 uppercase" value={row.trade} onChange={(event) => updateScannedAssignment(row.id, { trade: event.target.value.toUpperCase() })} /></td><td className="p-2"><Input type="number" min={1} max={10} className="w-20" value={row.duration} onChange={(event) => updateScannedAssignment(row.id, { duration: Number(event.target.value) })} /></td><td className="p-2"><NativeSelect className="w-28" value={row.scheduler} onChange={(event) => updateScannedAssignment(row.id, { scheduler: event.target.value })}>{Object.keys(schedulerStyles).map((name) => <NativeSelectOption key={name} value={name}>{name}</NativeSelectOption>)}</NativeSelect></td><td className="p-2"><span className={`rounded-full px-2 py-1 text-xs font-black ${row.confidence >= .8 ? "bg-emerald-50 text-emerald-700" : row.confidence >= .55 ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-700"}`}>{Math.round(row.confidence * 100)}%</span></td></tr>)}</tbody></table></div>
            <label className="mt-4 flex items-start gap-3 rounded-xl border border-[#dce2e7] bg-white p-4"><input type="checkbox" checked={replaceRange} onChange={(event) => setReplaceRange(event.target.checked)} className="mt-1 size-4 accent-[#f36b21]" /><span><span className="block font-black text-[#273845]">Replace the existing schedule in this detected date range</span><span className="mt-1 block text-sm text-[#6f7c88]">Leave this off to add only new entries without removing anything already scheduled.</span></span></label>
            <DialogFooter className="mt-6"><Button variant="outline" onClick={() => setImportDialogOpen(false)}>Cancel</Button><Button className="bg-[#f36b21] text-white hover:bg-[#d95816]" disabled={applyingImport || !scanResult.assignments.some((row) => row.enabled)} onClick={() => void applyBoardPhoto()}>{applyingImport ? <><LoaderCircle className="animate-spin" /> Updating board…</> : <><Check /> Approve and update board</>}</Button></DialogFooter>
          </div>}
        </DialogContent>
      </Dialog>

      <Dialog open={jobDialogOpen} onOpenChange={setJobDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <form onSubmit={addJob}>
            <DialogHeader><DialogTitle>Add a job</DialogTitle><DialogDescription>Create a card in the job deck or place it directly on the schedule.</DialogDescription></DialogHeader>
            <JobFields form={jobForm} setForm={setJobForm} crews={board.crews} days={days} />
            <DialogFooter className="mt-6"><Button type="button" variant="outline" onClick={() => setJobDialogOpen(false)}>Cancel</Button><Button disabled={saving || !jobForm.jobNumber.trim()} className="bg-[#f36b21] text-white hover:bg-[#d95816]">{saving ? "Adding…" : "Add job"}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={crewDialogOpen} onOpenChange={setCrewDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <form onSubmit={addCrew}>
            <DialogHeader><DialogTitle>Add a crew member</DialogTitle><DialogDescription>Add another row to the production board.</DialogDescription></DialogHeader>
            <div className="mt-5"><label className="mb-2 block text-sm font-bold">Name</label><Input autoFocus value={crewName} onChange={(event) => setCrewName(event.target.value)} placeholder="Crew member name" /></div>
            <DialogFooter className="mt-6"><Button type="button" variant="outline" onClick={() => setCrewDialogOpen(false)}>Cancel</Button><Button disabled={saving || !crewName.trim()}>{saving ? "Adding…" : "Add crew"}</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={directoryDialogOpen} onOpenChange={(open) => { setDirectoryDialogOpen(open); if (!open) setDirectoryEditing(null); }}>
        <DialogContent className="sm:max-w-lg">
          <form onSubmit={saveDirectoryJob}>
            <DialogHeader><DialogTitle>{directoryEditing ? `Edit job #${directoryEditing.jobNumber}` : "Add a job to the directory"}</DialogTitle><DialogDescription>This customer information will open whenever you click the matching job number on the schedule.</DialogDescription></DialogHeader>
            <div className="mt-5 grid gap-4">
              <div><label className="mb-2 block text-sm font-bold">Job number</label><Input autoFocus={!directoryEditing} required disabled={Boolean(directoryEditing)} value={directoryForm.jobNumber} onChange={(event) => setDirectoryForm({ ...directoryForm, jobNumber: event.target.value })} placeholder="e.g. 8592" /></div>
              <div><label className="mb-2 block text-sm font-bold">Customer name</label><Input value={directoryForm.customerName} onChange={(event) => setDirectoryForm({ ...directoryForm, customerName: event.target.value })} placeholder="Customer name" /></div>
              <div><label className="mb-2 block text-sm font-bold">Address</label><Textarea value={directoryForm.address} onChange={(event) => setDirectoryForm({ ...directoryForm, address: event.target.value })} placeholder="Street, city, state, ZIP" /></div>
            </div>
            <DialogFooter className="mt-6 sm:justify-between">
              <div>{directoryEditing && !directoryEditing.id.startsWith("pending-") && <Button type="button" variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => void deleteDirectoryJob()}><Trash2 /> Remove</Button>}</div>
              <div className="flex gap-2"><Button type="button" variant="outline" onClick={() => setDirectoryDialogOpen(false)}>Cancel</Button><Button disabled={saving || !directoryForm.jobNumber.trim()}>{saving ? "Saving…" : "Save customer info"}</Button></div>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Sheet open={Boolean(infoJobNumber)} onOpenChange={(open) => !open && setInfoJobNumber(null)}>
        <SheetContent className="w-full border-l-[#d7dee5] sm:max-w-md">
          <SheetHeader className="border-b border-[#e1e6ea] px-6 py-6"><SheetTitle className="text-2xl">Job #{infoJobNumber}</SheetTitle><SheetDescription>Customer information from the Jobs directory.</SheetDescription></SheetHeader>
          <div className="space-y-6 px-6 py-7">
            <div className="flex gap-3"><div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#fff0e7] text-[#e35f1d]"><UserRound className="size-5" /></div><div><p className="text-[11px] font-black uppercase tracking-[.14em] text-[#8a959f]">Customer</p><p className={`mt-1 font-black ${infoJob?.customerName ? "text-[#223340]" : "text-[#929da7]"}`}>{infoJob?.customerName || "Not added yet"}</p></div></div>
            <div className="flex gap-3"><div className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#edf5fb] text-[#326d98]"><MapPin className="size-5" /></div><div><p className="text-[11px] font-black uppercase tracking-[.14em] text-[#8a959f]">Job address</p><p className={`mt-1 whitespace-pre-line font-semibold ${infoJob?.address ? "text-[#3c4d5b]" : "text-[#929da7]"}`}>{infoJob?.address || "Not added yet"}</p></div></div>
            {!infoJob?.customerName && !infoJob?.address && <div className="rounded-xl border border-[#f2d4c3] bg-[#fff8f3] p-4 text-sm font-semibold text-[#8d4a25]">This job came from the physical board. Add the customer details once and they will be available from every matching schedule card.</div>}
          </div>
          <SheetFooter className="border-t border-[#e1e6ea] px-6 py-5">
            {infoJob?.projectId && onOpenProject && <Button onClick={() => { onOpenProject(infoJob.projectId!); setInfoJobNumber(null); }}><BriefcaseBusiness /> Open RPM project</Button>}
            {!infoJob?.projectId && <Button onClick={() => { const number = infoJobNumber ?? ""; setInfoJobNumber(null); openDirectoryJob(infoJob ?? undefined, number); }}><Pencil /> {infoJob ? "Edit customer information" : "Add customer information"}</Button>}
            {board.assignments.find((item) => item.jobNumber === infoJobNumber) && <Button variant="outline" onClick={() => { const item = board.assignments.find((assignment) => assignment.jobNumber === infoJobNumber); if (item) setSelectedId(item.id); setInfoJobNumber(null); }}><GripVertical /> Move schedule card</Button>}
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <Sheet open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <SheetContent className="w-full overflow-y-auto border-l-[#d7dee5] sm:max-w-md">
          {editing && (
            <form onSubmit={updateJob} className="flex min-h-full flex-col">
              <SheetHeader className="border-b border-[#e1e6ea] px-6 py-6"><SheetTitle className="text-xl">Edit job #{editing.jobNumber}</SheetTitle><SheetDescription>Update the card, move it, or return it to the job deck.</SheetDescription></SheetHeader>
              <div className="flex-1 px-6">
                <JobFields
                  form={{ jobNumber: editing.jobNumber, customer: editing.customer, trade: editing.trade, scheduler: editing.scheduler, duration: String(editing.duration), notes: editing.notes, crewId: editing.crewId ?? "", startDate: editing.startDate ?? "" }}
                  setForm={(next) => setEditing((current) => current ? ({ ...current, ...next, duration: Number(next.duration), crewId: next.crewId || null, startDate: next.startDate || null }) : current)}
                  crews={board.crews}
                  days={days}
                />
              </div>
              <SheetFooter className="border-t border-[#e1e6ea] px-6 py-5">
                <Button type="submit" disabled={saving}>Save changes</Button>
                <Button type="button" variant="outline" onClick={() => void moveAssignment(editing.id, null, null)}><RotateCcw /> Return to job deck</Button>
                <Button type="button" variant="ghost" className="text-red-600 hover:bg-red-50 hover:text-red-700" onClick={() => void deleteJob()}><Trash2 /> Remove job</Button>
              </SheetFooter>
            </form>
          )}
        </SheetContent>
      </Sheet>
    </main>
  );
}

function Stat({ icon, value, label }: { icon: ReactNode; value: string; label: string }) {
  return <div className="flex items-center gap-2.5 text-white/70 [&_svg]:size-4">{icon}<div><span className="font-black text-white">{value}</span><span className="ml-1.5 text-xs font-semibold uppercase tracking-wide">{label}</span></div></div>;
}

function JobCard({ item, compact = false, dense = false, micro = false, selected, onOpenInfo, onSelect, onEdit }: { item: Assignment; compact?: boolean; dense?: boolean; micro?: boolean; selected: boolean; onOpenInfo: () => void; onSelect: () => void; onEdit: () => void }) {
  const scheduler = schedulerStyles[item.scheduler] ?? { ink: "#64748b", bg: "#f1f5f9" };
  return (
    <div title={`Scheduled by ${item.scheduler}`} draggable onDragStart={(event) => { event.dataTransfer.setData("application/rhino-assignment", item.id); event.dataTransfer.effectAllowed = "move"; }} onClick={(event) => { event.stopPropagation(); onOpenInfo(); }} className={`job-card group/card relative cursor-pointer border transition hover:-translate-y-0.5 hover:shadow-md ${dense ? `rounded-md ${micro ? "px-0.5 py-1" : "px-1.5 py-0.5"} shadow-sm` : "rounded-lg px-2.5 py-2 shadow-[0_3px_9px_rgba(28,42,53,.08)]"} ${compact ? "w-full" : dense ? "min-w-[110px] max-w-[145px]" : "min-w-[150px] max-w-[190px]"} ${selected ? "ring-2 ring-[#f36b21] ring-offset-1" : ""}`} style={{ background: scheduler.bg, color: scheduler.ink, borderColor: `${scheduler.ink}45` }}>
      <div className="flex items-center justify-between gap-0.5"><span className={`${micro ? "text-[9px] leading-3 tracking-normal" : dense ? "text-xs leading-4" : ""} truncate font-black tracking-wide underline decoration-transparent underline-offset-2 transition group-hover/card:decoration-current`}>#{item.jobNumber}</span><span className={`flex ${micro ? "hidden group-hover/card:flex" : ""}`}><button type="button" className={`rounded opacity-60 transition hover:bg-black/5 hover:opacity-100 ${dense ? "hidden p-0.5 group-hover/card:block" : "p-1"}`} aria-label={`Move job ${item.jobNumber}`} onClick={(event) => { event.stopPropagation(); onSelect(); }}><GripVertical className={dense ? "size-3" : "size-3.5"} /></button><button type="button" className={`rounded opacity-60 transition hover:bg-black/5 hover:opacity-100 ${dense ? "p-0.5" : "p-1"}`} aria-label={`Edit schedule for job ${item.jobNumber}`} onClick={(event) => { event.stopPropagation(); onEdit(); }}><Pencil className={dense ? "size-3" : "size-3.5"} /></button></span></div>
      {!micro && <div className={`${dense ? "text-[9px] leading-3" : "mt-1 text-[11px]"} flex items-center gap-1 font-extrabold uppercase tracking-[.08em] opacity-80`}><span className="size-1.5 rounded-full" style={{ background: scheduler.ink }} />{item.trade}{!dense && <span className="ml-auto normal-case tracking-normal opacity-70">{item.scheduler}{item.duration > 1 ? ` · ${item.duration}d` : ""}</span>}</div>}
      {!compact && item.customer && <p className="mt-1 truncate text-xs font-semibold opacity-75">{item.customer}</p>}
    </div>
  );
}

function JobFields({ form, setForm, crews, days }: { form: JobForm; setForm: (form: JobForm) => void; crews: Crew[]; days: Date[] }) {
  return (
    <div className="mt-5 grid gap-4 sm:grid-cols-2">
      <div><label className="mb-2 block text-sm font-bold">Job number</label><Input value={form.jobNumber} onChange={(event) => setForm({ ...form, jobNumber: event.target.value })} placeholder="e.g. 8592" required /></div>
      <div><label className="mb-2 block text-sm font-bold">Customer or short label</label><Input value={form.customer} onChange={(event) => setForm({ ...form, customer: event.target.value })} placeholder="Optional" /></div>
      <div><label className="mb-2 block text-sm font-bold">Scheduled by</label><NativeSelect className="w-full font-bold" value={form.scheduler} onChange={(event) => setForm({ ...form, scheduler: event.target.value })}>{!schedulerStyles[form.scheduler] && <NativeSelectOption value={form.scheduler}>{form.scheduler}</NativeSelectOption>}{Object.entries(schedulerStyles).map(([name, style]) => <NativeSelectOption key={name} value={name} style={{ color: style.ink }}>{name}</NativeSelectOption>)}</NativeSelect></div>
      <div><label className="mb-2 block text-sm font-bold">Trade</label><NativeSelect className="w-full" value={form.trade} onChange={(event) => setForm({ ...form, trade: event.target.value })}>{Object.keys(tradeStyles).map((trade) => <NativeSelectOption key={trade} value={trade}>{trade}</NativeSelectOption>)}</NativeSelect></div>
      <div><label className="mb-2 block text-sm font-bold">Duration</label><NativeSelect className="w-full" value={form.duration} onChange={(event) => setForm({ ...form, duration: event.target.value })}>{[1,2,3,4,5,6,7,8,9,10].map((day) => <NativeSelectOption key={day} value={String(day)}>{day} work day{day > 1 ? "s" : ""}</NativeSelectOption>)}</NativeSelect></div>
      <div><label className="mb-2 block text-sm font-bold">Assign to</label><NativeSelect className="w-full" value={form.crewId} onChange={(event) => setForm({ ...form, crewId: event.target.value })}><NativeSelectOption value="">Job deck</NativeSelectOption>{crews.map((crew) => <NativeSelectOption key={crew.id} value={crew.id}>{crew.name}</NativeSelectOption>)}</NativeSelect></div>
      <div><label className="mb-2 block text-sm font-bold">Start date</label><Input type="date" value={form.startDate} min={cleanDate(days[0])} onChange={(event) => setForm({ ...form, startDate: event.target.value })} /></div>
      <div className="sm:col-span-2"><label className="mb-2 block text-sm font-bold">Notes</label><Textarea value={form.notes} onChange={(event) => setForm({ ...form, notes: event.target.value })} placeholder="Access, material, or crew notes" /></div>
    </div>
  );
}
