import { and, eq } from "drizzle-orm";
import { getChatGPTUser } from "../app/chatgpt-auth.ts";
import { getD1, getDb } from "../db/index.ts";
import { projectMembers, projects, revokedUsers, users } from "../db/schema.ts";
import { isManagerRole, initialUserState, isBootstrapOwner } from "./access-policy.ts";
import { superintendentIdForDisplayName } from "./superintendents.ts";

export type AppUserContext = {
  identity: NonNullable<Awaited<ReturnType<typeof getChatGPTUser>>>;
  profile: typeof users.$inferSelect;
  email: string;
};

export type AccessResult<T extends object = object> =
  | ({ error: Response } & Partial<T>)
  | (AppUserContext & T & { error?: never });

let membershipsReady: Promise<void> | null = null;

export async function ensureProjectMemberships() {
  if (membershipsReady) return membershipsReady;
  membershipsReady = (async () => {
    const d1 = await getD1();
    await d1.batch([
      d1.prepare(`CREATE TABLE IF NOT EXISTS project_members (
        project_id TEXT NOT NULL,
        email TEXT NOT NULL,
        access_level TEXT NOT NULL DEFAULT 'Field',
        assigned_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (email) REFERENCES users(email) ON DELETE CASCADE
      )`),
      d1.prepare("CREATE UNIQUE INDEX IF NOT EXISTS project_members_project_email_idx ON project_members(project_id, email)"),
      d1.prepare("CREATE INDEX IF NOT EXISTS project_members_email_idx ON project_members(email)"),
    ]);
  })().catch(error => {
    membershipsReady = null;
    throw error;
  });
  return membershipsReady;
}

export async function requireAppUser(): Promise<AccessResult> {
  const identity = await getChatGPTUser();
  if (!identity) {
    return { error: Response.json({ error: "Sign in required" }, { status: 401 }) };
  }

  const db = await getDb();
  const email = identity.email.trim().toLowerCase();
  const initial = initialUserState(email);
  if (!isBootstrapOwner(email)) {
    const [revocation] = await db.select({ email: revokedUsers.email }).from(revokedUsers).where(eq(revokedUsers.email, email)).limit(1);
    if (revocation) {
      return { error: Response.json({ error: "Your RPM dashboard access has been removed by an administrator" }, { status: 403 }) };
    }
  }
  let [profile] = await db.select().from(users).where(eq(users.email, email)).limit(1);

  if (!profile) {
    [profile] = await db.insert(users).values({
      email,
      displayName: identity.displayName,
      role: initial.role,
      active: initial.active,
    }).returning();
  } else {
    const updates: Partial<typeof users.$inferInsert> = {};
    if (profile.displayName !== identity.displayName) updates.displayName = identity.displayName;
    // The bootstrap owner is an emergency, non-removable access path until
    // user administration is deliberately enabled.
    if (isBootstrapOwner(email)) {
      if (profile.role !== "Office Admin") updates.role = "Office Admin";
      if (!profile.active) updates.active = true;
    }
    if (Object.keys(updates).length) {
      [profile] = await db.update(users).set(updates).where(eq(users.email, email)).returning();
    }
  }

  if (!profile.active && !isBootstrapOwner(email)) {
    return { error: Response.json({ error: "Your RPM account is awaiting administrator approval" }, { status: 403 }) };
  }

  return { identity, profile, email };
}

export async function requireManager(): Promise<AccessResult> {
  const access = await requireAppUser();
  if (access.error) return access;
  if (!isManagerRole(access.profile.role)) {
    return { error: Response.json({ error: "Project-manager access is required" }, { status: 403 }) };
  }
  return access;
}

export async function requireOfficeAdmin(): Promise<AccessResult> {
  const access = await requireAppUser();
  if (access.error) return access;
  if (access.profile.role !== "Office Admin") {
    return { error: Response.json({ error: "Office Administrator access is required" }, { status: 403 }) };
  }
  return access;
}

export async function accessibleProjectIds(access: AppUserContext): Promise<Set<string> | null> {
  if (isManagerRole(access.profile.role)) return null;
  await ensureProjectMemberships();
  const db = await getDb();
  const [memberRows, superintendentRows] = await Promise.all([
    db.select({ projectId: projectMembers.projectId }).from(projectMembers)
      .where(eq(projectMembers.email, access.email)),
    (() => {
      const superintendentId = superintendentIdForDisplayName(access.identity.displayName);
      return superintendentId
        ? db.select({ projectId: projects.id }).from(projects).where(eq(projects.superintendentId, superintendentId))
        : Promise.resolve([] as Array<{ projectId: string }>);
    })(),
  ]);
  return new Set([...memberRows, ...superintendentRows].map(row => row.projectId));
}

export async function requireProjectAccess(projectId: string): Promise<AccessResult<{ project: typeof projects.$inferSelect }>> {
  const access = await requireAppUser();
  if (access.error) return access;
  const db = await getDb();
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
  if (!project) {
    return { error: Response.json({ error: "Project not found" }, { status: 404 }) };
  }
  const superintendentId = superintendentIdForDisplayName(access.identity.displayName);
  await ensureProjectMemberships();
  const [membership] = await db.select({ email: projectMembers.email }).from(projectMembers)
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.email, access.email))).limit(1);
  const isMember = Boolean(membership);
  if (!isManagerRole(access.profile.role) && !isMember && (!superintendentId || project.superintendentId !== superintendentId)) {
    return { error: Response.json({ error: "You do not have access to this project" }, { status: 403 }) };
  }
  return { ...access, project };
}
