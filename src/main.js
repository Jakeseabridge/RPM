import "./styles.css";
import {
  getSession,
  loadUserContext,
  onAuthStateChange,
  signIn,
  signOut,
} from "./auth.js";
import { configurationError } from "./supabase.js";
import { createProject, loadDashboardData } from "./dashboard.js";

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];
const money = (value) => new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
}).format(Number(value || 0));
const escapeText = (value) => String(value ?? "").replace(
  /[&<>"']/g,
  (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[character],
);

const screens = ["authScreen", "loadingScreen", "errorScreen", "unauthorizedScreen", "appShell"];
const state = {
  context: null,
  data: { summary: {}, projects: [], actionItems: [], activityEvents: [], members: [] },
  groupMode: "manager",
};
let toastTimer;
let lastHandledUserId = null;

function showScreen(id) {
  screens.forEach((screenId) => {
    document.getElementById(screenId).hidden = screenId !== id;
  });
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 3000);
}

function showFatalError(error) {
  $("#errorMessage").textContent = error?.message || "RPM could not connect to Supabase.";
  showScreen("errorScreen");
}

function openModal(id) {
  const element = document.getElementById(id);
  element.classList.add("open");
  const focusable = element.querySelector("input, button, select");
  if (focusable) setTimeout(() => focusable.focus(), 30);
}

function closeModal(id) {
  document.getElementById(id).classList.remove("open");
}

function roleLabel(role) {
  return ({
    admin: "Administrator",
    office: "Office",
    project_manager: "Project manager",
    superintendent: "Superintendent",
    field: "Field",
  })[role] || "Member";
}

function initials(name) {
  return String(name || "RPM User")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function applyUserContext() {
  const { profile, membership, organization } = state.context;
  const name = profile.display_name;
  $$('[data-user-name]').forEach((element) => { element.textContent = name; });
  $$('[data-user-role]').forEach((element) => { element.textContent = roleLabel(membership.role); });
  $$('[data-user-initials]').forEach((element) => { element.textContent = initials(name); });
  $("#organizationName").textContent = organization.name;

  const hour = new Date().getHours();
  const salutation = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  $("#greeting").textContent = `${salutation}, ${name.split(/\s+/)[0]}.`;

  const canCreate = ["admin", "office", "project_manager"].includes(membership.role);
  $("#addProject").disabled = !canCreate;
  const navAdd = $('[data-nav="Add project"]');
  if (navAdd) navAdd.disabled = !canCreate;
}

async function handleSession(session) {
  if (!session?.user) {
    state.context = null;
    lastHandledUserId = null;
    showScreen("authScreen");
    return;
  }

  showScreen("loadingScreen");
  try {
    const context = await loadUserContext(session);
    if (!context) {
      lastHandledUserId = session.user.id;
      showScreen("unauthorizedScreen");
      return;
    }

    state.context = context;
    lastHandledUserId = session.user.id;
    applyUserContext();
    showScreen("appShell");
    await refreshDashboard();
  } catch (error) {
    showFatalError(error);
  }
}

async function refreshDashboard() {
  if (!state.context) return;

  const tableWrap = $("#projectTableWrap");
  tableWrap.setAttribute("aria-busy", "true");
  $("#dashboardError").hidden = true;

  try {
    state.data = await loadDashboardData(state.context.organization.id);
    renderDashboard();
  } catch (error) {
    $("#dashboardError").textContent = error?.message || "Dashboard data could not be loaded.";
    $("#dashboardError").hidden = false;
  } finally {
    tableWrap.setAttribute("aria-busy", "false");
  }
}

function renderMetrics() {
  const summary = state.data.summary;
  $("#activeCount").textContent = summary.active_projects ?? 0;
  $("#projectCount").textContent = state.data.projects.length;
  $("#preconstructionCount").textContent = `${summary.preconstruction_projects ?? 0} pre-construction`;
  $("#contractValue").textContent = money(summary.active_contract_value);
  $("#openActions").textContent = summary.open_action_items ?? 0;
  $("#attentionMeta").textContent = `${summary.projects_needing_attention ?? 0} need attention`;
  $("#fieldReports").textContent = `${summary.field_reports_this_week ?? 0} / ${summary.weekly_field_report_target ?? 0}`;
  $("#attentionCount").textContent = summary.projects_needing_attention ?? 0;
}

function filteredProjects() {
  const term = $("#search").value.trim().toLowerCase();
  const status = $("#statusFilter").value;

  return state.data.projects
    .filter((project) => {
      const matchesText = !term || [
        project.name,
        project.jobNumber,
        project.manager,
        project.superintendent,
        project.location,
        project.update,
        project.status,
      ].some((value) => String(value).toLowerCase().includes(term));
      const matchesStatus = status === "all"
        || (status === "attention" ? project.attention : !project.attention);
      return matchesText && matchesStatus;
    })
    .sort((a, b) => {
      const first = state.groupMode === "manager" ? a.manager : a.superintendent;
      const second = state.groupMode === "manager" ? b.manager : b.superintendent;
      return first.localeCompare(second) || a.name.localeCompare(b.name);
    });
}

function renderProjects() {
  const projects = filteredProjects();
  $("#ownerHeading").textContent = state.groupMode === "manager" ? "Project manager" : "Superintendent";
  $("#projectRows").innerHTML = projects.map((project) => `
    <tr>
      <td><button class="project-button" type="button" data-project="${project.id}">${escapeText(project.name)}</button><span class="job-number">${escapeText(project.jobNumber)} · ${escapeText(project.location)}</span></td>
      <td>${escapeText(state.groupMode === "manager" ? project.manager : project.superintendent)}</td>
      <td class="money">${money(project.valuation)}</td>
      <td><div class="progress"><span class="progress-track"><span class="progress-fill" style="width:${Math.max(0, Math.min(100, project.progress))}%"></span></span><b>${project.progress}%</b></div></td>
      <td><span class="status ${project.attention ? "attention" : ""}">${project.attention ? "Attention" : "On track"}</span></td>
      <td>${escapeText(project.update)}</td>
    </tr>
  `).join("");
  $("#emptyState").hidden = projects.length > 0;
  $$("#projectRows [data-project]").forEach((button) => {
    button.addEventListener("click", () => showProject(Number(button.dataset.project)));
  });
}

function renderAttention() {
  const items = state.data.actionItems;
  const fallbackProjects = state.data.projects.filter((project) => project.attention);

  if (items.length) {
    $("#attentionList").innerHTML = items.map((item) => {
      const project = Array.isArray(item.projects) ? item.projects[0] : item.projects;
      const urgent = ["high", "urgent"].includes(item.priority);
      return `<li><span class="attention-icon ${urgent ? "" : "muted"}">${urgent ? "!" : "◷"}</span><div><strong>${escapeText(item.title)}</strong><small>${escapeText(project?.project_name || "Project")} · ${escapeText(project?.job_number || "")}</small></div><button type="button" data-project="${item.project_id}">Review</button></li>`;
    }).join("");
  } else if (fallbackProjects.length) {
    $("#attentionList").innerHTML = fallbackProjects.map((project) => `<li><span class="attention-icon">!</span><div><strong>${escapeText(project.update)}</strong><small>${escapeText(project.name)} · ${escapeText(project.jobNumber)}</small></div><button type="button" data-project="${project.id}">Review</button></li>`).join("");
  } else {
    $("#attentionList").innerHTML = '<li class="empty-attention">No projects currently require attention.</li>';
  }

  $$("#attentionList [data-project]").forEach((button) => {
    button.addEventListener("click", () => showProject(Number(button.dataset.project)));
  });
}

function renderActivity() {
  const events = state.data.activityEvents;
  if (!events.length) {
    $("#activityList").innerHTML = '<li class="empty-activity">No activity has been recorded yet.</li>';
    return;
  }

  $("#activityList").innerHTML = events.map((event) => {
    const badge = String(event.event_type || event.entity_type || "EV")
      .split("_")
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
    const timestamp = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" }).format(new Date(event.created_at));
    return `<li><span class="activity-badge">${escapeText(badge)}</span><div><strong>${escapeText(event.title)}</strong><p>${escapeText(event.description || "Activity recorded")}</p><time datetime="${escapeText(event.created_at)}">${escapeText(timestamp)}</time></div></li>`;
  }).join("");
}

function populateMemberOptions() {
  const managerSelect = $("#managerSelect");
  const superintendentSelect = $("#superintendentSelect");
  const managers = state.data.members.filter((member) => ["project_manager", "admin", "office"].includes(member.role));
  const superintendents = state.data.members.filter((member) => member.role === "superintendent");
  const options = (members) => '<option value="">Unassigned</option>' + members
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((member) => `<option value="${escapeText(member.userId)}">${escapeText(member.name)}</option>`)
    .join("");
  managerSelect.innerHTML = options(managers);
  superintendentSelect.innerHTML = options(superintendents);
}

function showProject(id) {
  const project = state.data.projects.find((item) => item.id === id);
  if (!project) return;

  $("#detailJob").textContent = project.jobNumber;
  $("#detailTitle").textContent = project.name;
  const fields = [
    ["Project manager", project.manager],
    ["Superintendent", project.superintendent],
    ["Location", project.location],
    ["Valuation", money(project.valuation)],
    ["Progress", `${project.progress}%`],
    ["Status", project.status],
    ["Current update", project.update],
    ["Attention", project.attention ? "Required" : "On track"],
  ];
  $("#detailGrid").innerHTML = fields.map(([label, value]) => `<div><small>${escapeText(label)}</small><strong>${escapeText(value)}</strong></div>`).join("");
  openModal("detailModal");
}

function renderDashboard() {
  renderMetrics();
  renderProjects();
  renderAttention();
  renderActivity();
  populateMemberOptions();
}

async function submitProject(event) {
  event.preventDefault();
  if (!state.context) return;

  const form = event.currentTarget;
  const button = $("#saveProjectButton");
  const message = $("#projectFormMessage");
  const formData = new FormData(form);
  button.disabled = true;
  button.textContent = "Creating…";
  message.textContent = "";

  try {
    await createProject({
      organizationId: state.context.organization.id,
      userId: state.context.user.id,
      values: {
        jobNumber: String(formData.get("jobNumber") || ""),
        name: String(formData.get("name") || ""),
        manager: String(formData.get("manager") || ""),
        superintendent: String(formData.get("superintendent") || ""),
        valuation: String(formData.get("valuation") || "0"),
        progress: String(formData.get("progress") || "0"),
        location: String(formData.get("location") || ""),
        status: String(formData.get("status") || "pre_construction"),
        targetStart: String(formData.get("targetStart") || ""),
        targetFinish: String(formData.get("targetFinish") || ""),
        update: String(formData.get("update") || ""),
      },
    });
    form.reset();
    closeModal("projectModal");
    await refreshDashboard();
    showToast("Project created successfully");
  } catch (error) {
    message.textContent = error?.message || "The project could not be created.";
  } finally {
    button.disabled = false;
    button.textContent = "Create project";
  }
}

function bindEvents() {
  $("#loginForm").addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = $("#loginButton");
    const message = $("#loginMessage");
    button.disabled = true;
    button.textContent = "Signing in…";
    message.textContent = "";
    try {
      const session = await signIn($("#loginEmail").value.trim(), $("#loginPassword").value);
      await handleSession(session);
    } catch (error) {
      message.textContent = error?.message || "Sign-in failed.";
    } finally {
      button.disabled = false;
      button.textContent = "Sign in";
    }
  });

  $("#projectForm").addEventListener("submit", submitProject);
  $("#search").addEventListener("input", renderProjects);
  $("#statusFilter").addEventListener("change", renderProjects);
  $$('[data-group]').forEach((button) => button.addEventListener("click", () => {
    state.groupMode = button.dataset.group;
    $$('[data-group]').forEach((item) => item.classList.toggle("active", item === button));
    renderProjects();
  }));

  $("#addProject").addEventListener("click", () => openModal("projectModal"));
  $$('[data-close]').forEach((button) => button.addEventListener("click", () => closeModal(button.dataset.close)));
  $$(".modal-backdrop").forEach((backdrop) => backdrop.addEventListener("mousedown", (event) => {
    if (event.target === backdrop) closeModal(backdrop.id);
  }));
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") $$(".open").forEach((element) => element.classList.remove("open"));
  });

  $("#focusSearch").addEventListener("click", () => {
    $("#search").focus();
    $("#search").scrollIntoView({ behavior: "smooth", block: "center" });
  });
  $("#notify").addEventListener("click", () => {
    const count = state.data.summary.projects_needing_attention ?? 0;
    showToast(count ? `${count} project${count === 1 ? "" : "s"} need attention` : "No projects currently need attention");
  });
  $("#viewActivity").addEventListener("click", async () => {
    await refreshDashboard();
    $("#activityPanel").scrollIntoView({ behavior: "smooth", block: "start" });
  });
  $$('[data-nav]').forEach((button) => button.addEventListener("click", () => {
    if (button.dataset.nav === "Add project" && !button.disabled) return openModal("projectModal");
    if (button.dataset.nav === "Company dashboard") return showToast("Company dashboard is already open");
    showToast(`${button.dataset.nav} is not connected yet`);
  }));

  const signOutHandler = async () => {
    try { await signOut(); } catch (error) { showFatalError(error); }
  };
  $("#signOutButton").addEventListener("click", signOutHandler);
  $("#errorSignOutButton").addEventListener("click", signOutHandler);
  $("#unauthorizedSignOutButton").addEventListener("click", signOutHandler);
  $("#retryButton").addEventListener("click", async () => {
    try { await handleSession(await getSession()); } catch (error) { showFatalError(error); }
  });
}

async function initialize() {
  bindEvents();
  if (configurationError) {
    showFatalError(new Error(configurationError));
    return;
  }

  onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT") {
      handleSession(null);
      return;
    }
    if (event === "SIGNED_IN" && session?.user?.id !== lastHandledUserId) {
      handleSession(session);
    }
  });

  try {
    await handleSession(await getSession());
  } catch (error) {
    showFatalError(error);
  }
}

initialize();
