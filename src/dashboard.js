import { requireSupabase } from "./supabase.js";

const STATUS_LABELS = {
  pre_construction: "Pre-construction",
  in_production: "In Production",
  on_hold: "On Hold",
  closeout: "Closeout",
  completed: "Completed",
  archived: "Archived",
};

export function statusLabel(status) {
  return STATUS_LABELS[status] || status || "Unknown";
}

function normalizeProject(row) {
  return {
    id: row.project_id,
    organizationId: row.organization_id,
    jobNumber: row.job_number,
    name: row.project_name,
    manager: row.project_managers || "Unassigned",
    superintendent: row.superintendents || "Unassigned",
    valuation: Number(row.valuation || 0),
    progress: Number(row.progress_percent || 0),
    status: statusLabel(row.status),
    statusValue: row.status,
    location: row.location || "Not entered",
    update: row.current_update || "No current update",
    attention: Boolean(row.needs_attention),
    targetStart: row.target_start,
    targetFinish: row.target_finish,
  };
}

function normalizeMember(row) {
  const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  if (!profile?.active) return null;

  return {
    userId: row.user_id,
    role: row.role,
    name: profile.display_name?.trim() || "Unnamed user",
  };
}

function throwFirstError(results) {
  const failed = results.find((result) => result.error);
  if (failed) throw failed.error;
}

export async function loadDashboardData(organizationId) {
  const client = requireSupabase();

  const results = await Promise.all([
    client
      .from("dashboard_summary")
      .select("*")
      .eq("organization_id", organizationId)
      .maybeSingle(),
    client
      .from("dashboard_project_directory")
      .select("*")
      .eq("organization_id", organizationId)
      .order("job_number", { ascending: true }),
    client
      .from("action_items")
      .select("id, title, description, priority, status, due_at, project_id, projects!inner(job_number, project_name, organization_id)")
      .eq("projects.organization_id", organizationId)
      .in("status", ["open", "in_progress"])
      .order("due_at", { ascending: true, nullsFirst: false })
      .limit(12),
    client
      .from("activity_events")
      .select("id, project_id, event_type, entity_type, title, description, created_at")
      .eq("organization_id", organizationId)
      .order("created_at", { ascending: false })
      .limit(6),
    client
      .from("organization_members")
      .select("user_id, role, profiles(id, display_name, active)")
      .eq("organization_id", organizationId)
      .eq("active", true),
  ]);

  throwFirstError(results);

  const [summaryResult, projectsResult, actionsResult, activityResult, membersResult] = results;
  const members = (membersResult.data || []).map(normalizeMember).filter(Boolean);

  return {
    summary: summaryResult.data || {
      active_projects: 0,
      preconstruction_projects: 0,
      active_contract_value: 0,
      open_action_items: 0,
      projects_needing_attention: 0,
      field_reports_this_week: 0,
      weekly_field_report_target: 0,
    },
    projects: (projectsResult.data || []).map(normalizeProject),
    actionItems: actionsResult.data || [],
    activityEvents: activityResult.data || [],
    members,
  };
}

export async function createProject({ organizationId, userId, values }) {
  const client = requireSupabase();
  const projectPayload = {
    organization_id: organizationId,
    job_number: values.jobNumber.trim(),
    project_name: values.name.trim(),
    location: values.location.trim(),
    valuation: Number(values.valuation || 0),
    progress_percent: Number(values.progress || 0),
    status: values.status,
    target_start: values.targetStart || null,
    target_finish: values.targetFinish || null,
    created_by: userId,
  };

  const { data: project, error: projectError } = await client
    .from("projects")
    .insert(projectPayload)
    .select("id, organization_id, job_number, project_name")
    .single();

  if (projectError) throw projectError;

  const assignments = [];
  if (values.manager) {
    assignments.push({
      project_id: project.id,
      user_id: values.manager,
      assignment_role: "project_manager",
      is_primary: true,
      assigned_by: userId,
    });
  }
  if (values.superintendent) {
    assignments.push({
      project_id: project.id,
      user_id: values.superintendent,
      assignment_role: "superintendent",
      is_primary: true,
      assigned_by: userId,
    });
  }

  if (assignments.length) {
    const { error } = await client.from("project_assignments").insert(assignments);
    if (error) {
      throw new Error(`Project ${project.job_number} was created, but its assignments could not be saved: ${error.message}`);
    }
  }

  if (values.update.trim()) {
    const { error } = await client.from("project_updates").insert({
      project_id: project.id,
      update_text: values.update.trim(),
      update_type: "general",
      created_by: userId,
    });
    if (error) {
      throw new Error(`Project ${project.job_number} was created, but its first update could not be saved: ${error.message}`);
    }
  }

  const { error: activityError } = await client.from("activity_events").insert({
    organization_id: organizationId,
    project_id: project.id,
    actor_id: userId,
    event_type: "project_created",
    entity_type: "project",
    entity_id: project.id,
    title: "Project created",
    description: `${project.job_number} · ${project.project_name}`,
    metadata: {},
  });

  if (activityError) {
    console.warn("Project created without an activity event", activityError);
  }

  return project;
}
