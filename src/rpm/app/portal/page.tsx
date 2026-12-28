"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type PortalData = {
  portal: { type: "Adjuster" | "Customer"; recipientName: string; permissions: Record<string, boolean> };
  project: { id: string; name: string };
  overview?: { jobNumber: string; address: string; status: string; targetStart: string };
  claimDetails?: { claimNumber: string; carrier: string; lossType: string };
  team?: { projectManagers: string; superintendent: string };
  milestones?: Array<Record<string, unknown>>;
  scopeSummary?: { total: number; itemCount: number; trades: Trade[] };
  scopeDetails?: Array<Record<string, unknown>>;
  schedule?: Trade[];
  lookahead?: { start: string; end: string; trades: Trade[] };
  financialSummary?: { contractValue: number; billed: number; paid: number; outstanding: number };
  materials?: Array<Record<string, unknown>>;
  dailyReports?: Array<Record<string, unknown> & { photos?: Array<Record<string, unknown>> }>;
  documents?: Array<Record<string, unknown>>;
  notes?: Note[];
};
type Trade = { trade: string; value: number; itemCount: number; completeCount: number; start: string; finish: string; assignedTo: string };
type Note = { id: string; authorType: string; authorName: string; body: string; createdAt: string };

const money = (value: unknown) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(Number(value || 0));
const date = (value: unknown) => value ? new Date(`${String(value).slice(0, 10)}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }) : "Not set";
const text = (value: unknown) => String(value || "—");

export default function ExternalProjectPortal() {
  const token = useMemo(() => typeof window === "undefined" ? "" : new URLSearchParams(window.location.search).get("token") || "", []);
  const [data, setData] = useState<PortalData | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(""), [note, setNote] = useState(""), [posting, setPosting] = useState(false);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/external-portal?token=${encodeURIComponent(token)}`, { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to open portal");
      setData(payload); setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to open portal"); }
    finally { setLoading(false); }
  }, [token]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (token) void load();
      else { setError("This portal link is incomplete"); setLoading(false); }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [load, token]);
  const postNote = async () => {
    if (!note.trim()) return;
    setPosting(true);
    try {
      const response = await fetch("/api/external-portal", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token, note }) });
      const payload = await response.json(); if (!response.ok) throw new Error(payload.error || "Unable to post update");
      setData(current => current ? { ...current, notes: payload.notes } : current); setNote(""); setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to post update"); }
    finally { setPosting(false); }
  };
  const assetUrl = (asset: string, id: unknown) => `/api/external-portal?token=${encodeURIComponent(token)}&asset=${asset}&id=${encodeURIComponent(String(id))}`;
  if (loading) return <main className="portal-shell portal-state"><img src="/rhino-restores-logo.png" alt="Rhino Restores"/><h1>Opening your project portal…</h1></main>;
  if (!data) return <main className="portal-shell portal-state"><img src="/rhino-restores-logo.png" alt="Rhino Restores"/><h1>Portal unavailable</h1><p>{error}</p><small>Ask your Rhino Restores contact for a new link.</small></main>;
  const projectLabel = `${data.overview?.jobNumber ? `${data.overview.jobNumber} · ` : ""}${data.project.name}`;
  return <main className="portal-shell">
    <header className="portal-header"><img src="/rhino-restores-logo.png" alt="Rhino Restores"/><div><small>RHINO RESTORES · {data.portal.type.toUpperCase()} PORTAL</small><h1>{projectLabel}</h1><p>{data.overview?.address || "Private project workspace"}</p></div><span>{data.overview?.status || "Project Portal"}</span></header>
    {error && <div className="portal-alert">{error}</div>}
    <section className="portal-welcome"><div><small>WELCOME</small><h2>{data.portal.recipientName || `${data.portal.type} project access`}</h2><p>This secure view contains only the information Rhino Restores shared for this project.</p></div>{data.overview && <div className="portal-facts"><span><small>TARGET START</small><strong>{date(data.overview.targetStart)}</strong></span><span><small>JOB NUMBER</small><strong>{data.overview.jobNumber || "—"}</strong></span></div>}</section>
    <div className="portal-grid">
      {data.claimDetails && <PortalCard title="Claim details"><dl><div><dt>Claim number</dt><dd>{data.claimDetails.claimNumber || "—"}</dd></div><div><dt>Carrier</dt><dd>{data.claimDetails.carrier || "—"}</dd></div><div><dt>Loss type</dt><dd>{data.claimDetails.lossType || "—"}</dd></div></dl></PortalCard>}
      {data.team && <PortalCard title="Rhino team"><dl><div><dt>Project manager</dt><dd>{data.team.projectManagers}</dd></div><div><dt>Superintendent</dt><dd>{data.team.superintendent}</dd></div></dl></PortalCard>}
      {data.financialSummary && <PortalCard title="Financial summary" wide><div className="portal-metrics"><span><small>CONTRACT</small><strong>{money(data.financialSummary.contractValue)}</strong></span><span><small>BILLED</small><strong>{money(data.financialSummary.billed)}</strong></span><span><small>PAID</small><strong>{money(data.financialSummary.paid)}</strong></span><span><small>OUTSTANDING</small><strong>{money(data.financialSummary.outstanding)}</strong></span></div></PortalCard>}
      {data.milestones && <PortalCard title="Milestones" wide><div className="portal-list">{data.milestones.map(item => <div key={text(item.id)}><span><strong>{text(item.title)}</strong><small>{text(item.trade)}{item.notes ? ` · ${text(item.notes)}` : ""}</small></span><span><b>{text(item.status)}</b><small>{date(item.targetDate)}</small></span></div>)}</div></PortalCard>}
      {data.scopeSummary && <PortalCard title="Scope summary" wide><div className="portal-card-heading"><p>{data.scopeSummary.itemCount} scope items</p><strong>{money(data.scopeSummary.total)}</strong></div><TradeTable trades={data.scopeSummary.trades} showValue /></PortalCard>}
      {data.scopeDetails && <PortalCard title="Detailed scope" wide><div className="portal-table"><div className="head"><span>Trade / area</span><span>Description</span><span>Quantity</span><span>Value</span><span>Status</span></div>{data.scopeDetails.map(item => <div key={text(item.id)}><span><strong>{text(item.trade)}</strong><small>{text(item.room)}</small></span><span>{text(item.description)}</span><span>{text(item.quantity)} {text(item.unit) === "—" ? "" : text(item.unit)}</span><span>{money(item.value)}</span><span>{text(item.status)}</span></div>)}</div></PortalCard>}
      {data.schedule && <PortalCard title="Full schedule" wide><TradeTable trades={data.schedule}/></PortalCard>}
      {data.lookahead && <PortalCard title="3-week look ahead" wide><p className="portal-subtitle">{date(data.lookahead.start)} – {date(data.lookahead.end)}</p><TradeTable trades={data.lookahead.trades}/></PortalCard>}
      {data.materials && <PortalCard title="Material list" wide><div className="portal-list">{data.materials.map(item => <div key={text(item.key)}><span><strong>{text(item.material)}</strong><small>{text(item.trade)}</small></span><span><b>{text(item.purchaseQuantity)} {text(item.purchaseUnit)}</b><small>{text(item.assumption)}</small></span></div>)}</div></PortalCard>}
      {data.dailyReports && <PortalCard title="Daily reports" wide><div className="portal-reports">{data.dailyReports.map(report => <article key={text(report.id)}><header><strong>{date(report.reportDate)}</strong><span>{text(report.crewCount)} crew</span></header><p><b>Work performed:</b> {text(report.workPerformed)}</p>{report.deliveries && <p><b>Deliveries:</b> {text(report.deliveries)}</p>}{report.issues && <p><b>Issues:</b> {text(report.issues)}</p>}{report.photos && report.photos.length > 0 && <div className="portal-photos">{report.photos.map(photo => <a key={text(photo.id)} href={assetUrl("daily-photo", photo.id)} target="_blank"><img src={assetUrl("daily-photo", photo.id)} alt={text(photo.fileName)}/></a>)}</div>}</article>)}</div></PortalCard>}
      {data.documents && <PortalCard title="Shared documents" wide><div className="portal-documents">{data.documents.map(document => <a key={text(document.id)} href={assetUrl("document", document.id)} target="_blank"><span>▣</span><div><strong>{text(document.title)}</strong><small>{text(document.category)} · {text(document.fileName)}</small></div><b>Open ↗</b></a>)}</div></PortalCard>}
      {data.notes && <PortalCard title="Project Notes and Updates" wide><p className="portal-subtitle">This conversation is private between Rhino Restores and the {data.portal.type.toLowerCase()} portal.</p><div className="portal-notes">{data.notes.length ? data.notes.map(item => <article className={item.authorType === "Rhino" ? "rhino" : "recipient"} key={item.id}><header><strong>{item.authorName}</strong><span>{new Date(item.createdAt).toLocaleString()}</span></header><p>{item.body}</p></article>) : <p>No updates have been posted yet.</p>}</div><div className="portal-compose"><textarea value={note} onChange={event => setNote(event.target.value)} placeholder={`Write an update to Rhino Restores…`} maxLength={5000}/><button onClick={postNote} disabled={posting || !note.trim()}>{posting ? "Posting…" : "Post update"}</button></div></PortalCard>}
    </div>
    <footer className="portal-footer"><img src="/rhino-restores-logo.png" alt=""/><span>Rhino Project Management</span><small>Secure project-specific portal</small></footer>
  </main>;
}

function PortalCard({ title, wide, children }: { title: string; wide?: boolean; children: React.ReactNode }) {
  return <section className={`portal-card${wide ? " wide" : ""}`}><h3>{title}</h3>{children}</section>;
}

function TradeTable({ trades, showValue = false }: { trades: Trade[]; showValue?: boolean }) {
  return trades.length ? <div className="portal-trades">{trades.map(trade => <div key={trade.trade}><span><strong>{trade.trade}</strong><small>{trade.itemCount} item{trade.itemCount === 1 ? "" : "s"}{trade.assignedTo ? ` · ${trade.assignedTo}` : ""}</small></span>{showValue && <b>{money(trade.value)}</b>}<span><strong>{trade.completeCount}/{trade.itemCount} complete</strong><small>{date(trade.start)} – {date(trade.finish)}</small></span></div>)}</div> : <p>No work is scheduled in this period.</p>;
}
