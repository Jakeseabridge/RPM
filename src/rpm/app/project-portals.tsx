"use client";

import { useCallback, useEffect, useState } from "react";
import { PORTAL_PERMISSION_DEFINITIONS, defaultPortalPermissions, type PortalPermissions, type PortalType } from "../lib/portal-permissions";

type PortalRecord = {
  id: string; portalType: PortalType; recipientName: string; recipientEmail: string; permissions: PortalPermissions;
  active: boolean; createdAt: string; updatedAt: string; lastAccessedAt: string;
};
type PortalNote = { id: string; channel: PortalType; authorType: string; authorName: string; body: string; createdAt: string };
type PortalDraft = { recipientName: string; recipientEmail: string; permissions: PortalPermissions };

const TYPES: PortalType[] = ["Adjuster", "Customer"];
const blankDraft = (): PortalDraft => ({ recipientName: "", recipientEmail: "", permissions: defaultPortalPermissions() });

export default function ProjectPortals({ projectId, projectName, flash }: { projectId: string; projectName: string; flash: (message: string) => void }) {
  const [portals, setPortals] = useState<PortalRecord[]>([]), [notes, setNotes] = useState<PortalNote[]>([]), [loading, setLoading] = useState(true), [busy, setBusy] = useState(""), [error, setError] = useState("");
  const [drafts, setDrafts] = useState<Record<PortalType, PortalDraft>>({ Adjuster: blankDraft(), Customer: blankDraft() });
  const [links, setLinks] = useState<Record<PortalType, string>>({ Adjuster: "", Customer: "" });
  const [noteDrafts, setNoteDrafts] = useState<Record<PortalType, string>>({ Adjuster: "", Customer: "" });
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/project-portals?projectId=${encodeURIComponent(projectId)}`), payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to load external portals");
      setPortals(payload.portals || []); setNotes(payload.notes || []);
      setDrafts(current => {
        const next = { ...current };
        for (const type of TYPES) {
          const portal = (payload.portals || []).find((item: PortalRecord) => item.portalType === type);
          if (portal) next[type] = { recipientName: portal.recipientName, recipientEmail: portal.recipientEmail, permissions: portal.permissions };
        }
        return next;
      });
      setError("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to load external portals"); }
    finally { setLoading(false); }
  }, [projectId]);
  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);
  const updateDraft = (type: PortalType, updates: Partial<PortalDraft>) => setDrafts(current => ({ ...current, [type]: { ...current[type], ...updates } }));
  const togglePermission = (type: PortalType, key: keyof PortalPermissions) => updateDraft(type, { permissions: { ...drafts[type].permissions, [key]: !drafts[type].permissions[key] } });
  const generate = async (type: PortalType) => {
    setBusy(`${type}-generate`); setError("");
    try {
      const response = await fetch("/api/project-portals", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "generate", projectId, portalType: type, ...drafts[type] }) }), payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to generate portal link");
      setLinks(current => ({ ...current, [type]: payload.link })); await load(); flash(`${type} portal link generated. Any previous ${type.toLowerCase()} link is now invalid.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to generate portal link"); }
    finally { setBusy(""); }
  };
  const save = async (type: PortalType) => {
    setBusy(`${type}-save`); setError("");
    try {
      const response = await fetch("/api/project-portals", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ projectId, portalType: type, ...drafts[type] }) }), payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to save permissions");
      await load(); flash(`${type} portal permissions updated.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save portal permissions"); }
    finally { setBusy(""); }
  };
  const revoke = async (type: PortalType) => {
    if (!window.confirm(`Revoke the ${type.toLowerCase()} link for ${projectName}? Anyone using it will immediately lose access.`)) return;
    setBusy(`${type}-revoke`); setError("");
    try {
      const response = await fetch("/api/project-portals", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ projectId, portalType: type }) }), payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to revoke portal");
      setLinks(current => ({ ...current, [type]: "" })); await load(); flash(`${type} portal access revoked.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to revoke portal"); }
    finally { setBusy(""); }
  };
  const copy = async (type: PortalType) => { await navigator.clipboard.writeText(links[type]); flash(`${type} portal link copied.`); };
  const email = (type: PortalType) => {
    const draft = drafts[type], subject = `${projectName} | Rhino Restores ${type} Portal`, body = `Hello${draft.recipientName ? ` ${draft.recipientName}` : ""},\n\nUse this secure link to view updates for ${projectName}:\n${links[type]}\n\nThis link is for this project only. Please do not forward it.\n\nRhino Restores`;
    window.location.href = `mailto:${encodeURIComponent(draft.recipientEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };
  const postNote = async (type: PortalType) => {
    const note = noteDrafts[type].trim(); if (!note) return;
    setBusy(`${type}-note`); setError("");
    try {
      const response = await fetch("/api/project-portals", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "note", projectId, portalType: type, note }) }), payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to post update");
      setNotes(payload.notes || []); setNoteDrafts(current => ({ ...current, [type]: "" })); flash(`Update posted to the ${type.toLowerCase()} channel.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to post update"); }
    finally { setBusy(""); }
  };
  if (loading) return <div className="workspace-empty">Loading external portals…</div>;
  return <div className="external-portals">
    <div className="workspace-heading"><div><h3>External project portals</h3><p>Issue separate, revocable, project-only links. Adjuster and customer conversations never cross.</p></div><span>2 PRIVATE CHANNELS</span></div>
    {error && <p className="form-error">{error}</p>}
    <div className="portal-security-note"><strong>Secure by design</strong><p>Links contain a high-entropy token; RPM stores only its hash. Regenerating or revoking a link immediately invalidates the old one. Sensitive permissions begin turned off.</p></div>
    <div className="portal-admin-grid">{TYPES.map(type => {
      const portal = portals.find(item => item.portalType === type), active = Boolean(portal?.active), channelNotes = notes.filter(item => item.channel === type);
      return <section className={`portal-admin-card ${type.toLowerCase()}`} key={type}>
        <header><div><small>{type.toUpperCase()} ACCESS</small><h4>{type} portal</h4></div><span className={active ? "active" : "inactive"}>{active ? "ACTIVE" : "NOT SHARED"}</span></header>
        <div className="portal-recipient-fields"><label>Recipient name<input value={drafts[type].recipientName} onChange={event => updateDraft(type, { recipientName: event.target.value })} placeholder={`${type} name`}/></label><label>Recipient email<input type="email" value={drafts[type].recipientEmail} onChange={event => updateDraft(type, { recipientEmail: event.target.value })} placeholder={`${type.toLowerCase()}@example.com`}/></label></div>
        <div className="portal-permission-heading"><div><strong>Viewing permissions</strong><small>Choose exactly what this link can see.</small></div><button onClick={() => updateDraft(type, { permissions: defaultPortalPermissions() })}>Reset safe defaults</button></div>
        <div className="portal-permission-list">{PORTAL_PERMISSION_DEFINITIONS.map(item => <label key={item.key}><input type="checkbox" checked={drafts[type].permissions[item.key]} onChange={() => togglePermission(type, item.key)}/><span><strong>{item.label}</strong><small>{item.description}</small></span></label>)}</div>
        <div className="portal-link-actions"><button className="primary" onClick={() => generate(type)} disabled={Boolean(busy)}>{busy === `${type}-generate` ? "Generating…" : active ? "Regenerate link" : "Generate link"}</button>{active && <button className="secondary" onClick={() => save(type)} disabled={Boolean(busy)}>Save permissions</button>}{active && <button className="project-delete" onClick={() => revoke(type)} disabled={Boolean(busy)}>Revoke access</button>}</div>
        {links[type] ? <div className="portal-generated-link"><input readOnly value={links[type]}/><button onClick={() => copy(type)}>Copy</button><button onClick={() => email(type)}>Email link</button><a href={links[type]} target="_blank" rel="noreferrer">Preview ↗</a><small>Copy this link now. For security, RPM will not display the secret again after this page reloads.</small></div> : active && <p className="portal-link-hint">This portal is active. Regenerate it when you need a fresh link to copy or email; the prior link will be revoked.</p>}
        <div className="portal-channel"><header><div><strong>{type} Project Notes and Updates</strong><small>Visible only to Rhino and this {type.toLowerCase()} portal.</small></div><b>{channelNotes.length}</b></header><div className="portal-channel-messages">{channelNotes.length ? channelNotes.map(item => <article className={item.authorType === "Rhino" ? "rhino" : "external"} key={item.id}><div><strong>{item.authorName}</strong><small>{new Date(item.createdAt).toLocaleString()}</small></div><p>{item.body}</p></article>) : <p>No messages in this channel yet.</p>}</div><textarea value={noteDrafts[type]} onChange={event => setNoteDrafts(current => ({ ...current, [type]: event.target.value }))} placeholder={`Post a Rhino update to the ${type.toLowerCase()} portal…`} maxLength={5000}/><button className="secondary" onClick={() => postNote(type)} disabled={Boolean(busy) || !noteDrafts[type].trim()}>{busy === `${type}-note` ? "Posting…" : `Post to ${type}`}</button></div>
        {portal?.lastAccessedAt && <p className="portal-last-seen">Last opened {new Date(portal.lastAccessedAt).toLocaleString()}</p>}
      </section>;
    })}</div>
  </div>;
}
