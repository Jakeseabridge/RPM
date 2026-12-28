"use client";

import { useEffect, useMemo, useState } from "react";

type ManagedUser = {
  email: string;
  displayName: string;
  role: string;
  active: boolean;
  createdAt: string;
  protectedOwner: boolean;
  projectIds: string[];
};

type ManagedProject = {
  id: string;
  jobNumber: string;
  name: string;
  address: string;
  status: string;
};

type UserForm = {
  email: string;
  displayName: string;
  role: string;
  active: boolean;
  projectIds: string[];
};

const blankForm = (): UserForm => ({
  email: "",
  displayName: "",
  role: "Field Crew",
  active: false,
  projectIds: [],
});

export default function UserManagement({ flash }: { flash: (message: string) => void }) {
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [projects, setProjects] = useState<ManagedProject[]>([]);
  const [roles, setRoles] = useState<string[]>([]);
  const [selectedEmail, setSelectedEmail] = useState("");
  const [form, setForm] = useState<UserForm>(blankForm);
  const [search, setSearch] = useState("");
  const [projectSearch, setProjectSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [error, setError] = useState("");
  const [currentUserEmail, setCurrentUserEmail] = useState("");

  const selectUser = (user: ManagedUser) => {
    setSelectedEmail(user.email);
    setForm({
      email: user.email,
      displayName: user.displayName,
      role: user.role,
      active: user.active,
      projectIds: user.projectIds || [],
    });
    setError("");
  };

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/users");
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to load users");
      setUsers(data.users || []);
      setProjects(data.projects || []);
      setRoles(data.roles || []);
      setCurrentUserEmail(data.currentUserEmail || "");
      if (!selectedEmail && data.users?.length) selectUser(data.users[0]);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to load users");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // The request completes asynchronously and initializes this screen's local state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    // The admin screen owns its refresh lifecycle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const beginAdd = () => {
    setSelectedEmail("");
    setForm(blankForm());
    setProjectSearch("");
    setError("");
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/users", {
        method: selectedEmail ? "PATCH" : "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to save user");
      flash(selectedEmail ? `${form.displayName} updated` : `${form.displayName} added to RPM`);
      setSelectedEmail(data.user.email);
      await load();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to save user");
    } finally {
      setBusy(false);
    }
  };

  const removeAccess = async () => {
    const user = users.find(item => item.email === selectedEmail);
    if (!user || user.protectedOwner || user.email === currentUserEmail) return;
    if (!window.confirm(`Remove ${user.displayName} from RPM?\n\nThis immediately blocks dashboard access and clears all project permissions. To restore access later, add the employee again.`)) return;
    setRemoving(true);
    setError("");
    try {
      const response = await fetch("/api/users", {
        method: "DELETE",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: user.email }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to remove user access");
      const remaining = users.filter(item => item.email !== user.email);
      setUsers(remaining);
      if (remaining.length) selectUser(remaining[0]);
      else beginAdd();
      flash(`${data.displayName || user.displayName} removed from RPM`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to remove user access");
    } finally {
      setRemoving(false);
    }
  };

  const sendInvitation = async () => {
    const employee = users.find(item => item.email === selectedEmail);
    if (!employee || employee.protectedOwner) return;
    setInviting(true);
    setError("");
    try {
      const response = await fetch("/api/user-invitations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "create", email: employee.email }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Unable to create invitation");
      const inviteUrl = `${window.location.origin}/?invite=${encodeURIComponent(data.token)}`;
      const expires = new Date(data.expiresAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
      const subject = `Your Rhino Project Management invitation`;
      const body = `Hi ${data.displayName},

You have been approved for Rhino Project Management as ${data.role}.

Open your RPM dashboard:
${inviteUrl}

Invitation code: ${data.invitationCode}
This one-time invitation expires ${expires}.

Important:
• Use the exact work email ${data.email}.
• First accept the separate ChatGPT Business/RPM Site invitation from your administrator, if you have not already.
• Then open the RPM link above while signed in with that work account.

Rhino Restores`;
      window.location.href = `mailto:${encodeURIComponent(data.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      flash(`Invitation email prepared for ${data.displayName}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to create invitation");
    } finally {
      setInviting(false);
    }
  };

  const selected = users.find(user => user.email === selectedEmail);
  const isProtected = Boolean(selected?.protectedOwner || form.email.toLowerCase() === "jacob@haggertybuilds.com");
  const isCurrentUser = Boolean(selectedEmail && selectedEmail === currentUserEmail);
  const isManager = ["Office Admin", "Operations Manager", "Project Manager"].includes(form.role);
  const filteredUsers = users.filter(user => `${user.displayName} ${user.email} ${user.role}`.toLowerCase().includes(search.toLowerCase()));
  const filteredProjects = projects.filter(project => `${project.jobNumber} ${project.name} ${project.address}`.toLowerCase().includes(projectSearch.toLowerCase()));
  const activeCount = users.filter(user => user.active).length;
  const awaitingCount = users.filter(user => !user.active).length;
  const assignedCount = new Set(users.flatMap(user => user.projectIds || [])).size;
  const groupedRoles = useMemo(() => roles.map(role => ({ role, count: users.filter(user => user.role === role).length })), [roles, users]);

  return (
    <>
      <div className="page-title">
        <div>
          <div className="eyebrow">Office administration</div>
          <h1>Users & access</h1>
          <p>Approve employees, assign roles, and limit field access to specific projects.</p>
        </div>
        <button className="primary" onClick={beginAdd}>Add employee ＋</button>
      </div>

      <section className="access-safety-banner">
        <span>◆</span>
        <div>
          <strong>Protected owner access is active</strong>
          <p>Jacob Seabridge cannot be demoted or deactivated. Hosting access remains private until employees are separately invited.</p>
        </div>
      </section>

      <section className="access-metrics">
        <div><small>USERS</small><strong>{users.length}</strong><span>Known RPM accounts</span></div>
        <div><small>ACTIVE</small><strong>{activeCount}</strong><span>Approved for application access</span></div>
        <div><small>AWAITING APPROVAL</small><strong>{awaitingCount}</strong><span>Blocked until activated</span></div>
        <div><small>PROJECTS ASSIGNED</small><strong>{assignedCount}</strong><span>Limited-access coverage</span></div>
      </section>

      <section className="access-layout">
        <article className="panel user-directory">
          <header>
            <div><h2>User directory</h2><p>Select an employee to update access.</p></div>
            <span>{users.length}</span>
          </header>
          <input className="text-input" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search employees…" />
          <div className="role-counts">{groupedRoles.map(item => <span key={item.role}>{item.role}<b>{item.count}</b></span>)}</div>
          {loading ? <div className="access-empty">Loading users…</div> : filteredUsers.length ? (
            <div className="user-list">
              {filteredUsers.map(user => (
                <button key={user.email} className={selectedEmail === user.email ? "active" : ""} onClick={() => selectUser(user)}>
                  <span className="avatar orange">{user.displayName.split(/\s+/).map(part => part[0]).slice(0, 2).join("")}</span>
                  <span><strong>{user.displayName}</strong><small>{user.email}</small></span>
                  <span><b>{user.role}</b><em className={user.active ? "approved" : "pending"}>{user.active ? "Active" : "Pending"}</em></span>
                </button>
              ))}
            </div>
          ) : <div className="access-empty">No users match this search.</div>}
        </article>

        <form className="panel user-editor" onSubmit={save}>
          <header>
            <div>
              <div className="eyebrow">{selectedEmail ? "Edit employee" : "New employee"}</div>
              <h2>{selectedEmail ? form.displayName : "Create RPM access"}</h2>
              <p>{isProtected ? "Protected bootstrap owner" : isCurrentUser ? "Your signed-in administrator account" : "Changes apply at the employee’s next request."}</p>
            </div>
            {selectedEmail && <button type="button" className="secondary" onClick={beginAdd}>New user</button>}
          </header>

          <div className="user-fields">
            <label><span>EMPLOYEE NAME</span><input className="text-input" value={form.displayName} onChange={event => setForm(current => ({ ...current, displayName: event.target.value }))} placeholder="Full name" /></label>
            <label><span>WORK EMAIL</span><input className="text-input" type="email" value={form.email} disabled={Boolean(selectedEmail)} onChange={event => setForm(current => ({ ...current, email: event.target.value }))} placeholder="name@company.com" /></label>
            <label><span>ROLE</span><select className="text-input" value={form.role} disabled={isProtected} onChange={event => setForm(current => ({ ...current, role: event.target.value }))}>{roles.map(role => <option key={role}>{role}</option>)}</select></label>
            <label className="access-toggle"><span>ACCOUNT STATUS</span><button type="button" disabled={isProtected} className={form.active ? "active" : ""} onClick={() => setForm(current => ({ ...current, active: !current.active }))}><i>{form.active ? "✓" : ""}</i><b>{form.active ? "Approved and active" : "Awaiting approval"}</b></button></label>
          </div>

          <div className="role-guidance">
            <strong>{form.role}</strong>
            <p>{isManager ? "Full access to all projects, financials, reports, and project-management tools." : form.role === "Superintendent" ? "Access only to specifically assigned projects and field-production tools." : "Limited field access only to projects selected below."}</p>
          </div>

          <section className={isManager || isProtected ? "project-permissions disabled" : "project-permissions"}>
            <header><div><h3>Project authorization</h3><p>{isManager || isProtected ? "This role automatically has full project access." : "Choose every project this employee is allowed to open."}</p></div><span>{form.projectIds.length} selected</span></header>
            {!isManager && !isProtected && <>
              <input className="text-input" value={projectSearch} onChange={event => setProjectSearch(event.target.value)} placeholder="Search projects…" />
              <div className="permission-actions"><button type="button" onClick={() => setForm(current => ({ ...current, projectIds: projects.map(project => project.id) }))}>Select all</button><button type="button" onClick={() => setForm(current => ({ ...current, projectIds: [] }))}>Clear</button></div>
              <div className="project-permission-list">{filteredProjects.map(project => {
                const checked = form.projectIds.includes(project.id);
                return <label key={project.id}><input type="checkbox" checked={checked} onChange={event => setForm(current => ({ ...current, projectIds: event.target.checked ? [...new Set([...current.projectIds, project.id])] : current.projectIds.filter(id => id !== project.id) }))} /><span><strong>{project.jobNumber ? `${project.jobNumber} · ` : ""}{project.name}</strong><small>{project.address} · {project.status}</small></span></label>;
              })}</div>
            </>}
          </section>

          {error && <p className="form-error">{error}</p>}
          <footer>
            <div className="user-editor-footer-left">
              <span>{isProtected ? "Owner protection cannot be disabled." : isCurrentUser ? "You cannot remove your own signed-in account." : "Removing a user immediately revokes RPM dashboard access."}</span>
              {selectedEmail && !isProtected && !isCurrentUser && <button type="button" className="danger-button" onClick={removeAccess} disabled={busy || removing}>{removing ? "Removing…" : "Remove access"}</button>}
            </div>
            <div className="user-editor-footer-actions">
              {selectedEmail && !isProtected && <button type="button" className="secondary invite-button" onClick={sendInvitation} disabled={busy || removing || inviting}>{inviting ? "Preparing invitation…" : "Email invitation ✉"}</button>}
              <button className="primary" disabled={busy || removing || inviting}>{busy ? "Saving…" : selectedEmail ? "Save access changes" : "Add employee"}</button>
            </div>
          </footer>
        </form>
      </section>
    </>
  );
}
