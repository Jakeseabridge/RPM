import { asc, eq } from "drizzle-orm";
import { getDb } from "../../../db/index.ts";
import { projectMembers, projects, revokedUsers, userInvitations, users } from "../../../db/schema.ts";
import { APP_ROLES, BOOTSTRAP_OWNER_EMAIL, type AppRole } from "../../../lib/access-policy.ts";
import { ensureProjectMemberships, requireOfficeAdmin } from "../../../lib/server-auth.ts";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function cleanInput(body: {
  email?: string;
  displayName?: string;
  role?: string;
  active?: boolean;
  projectIds?: string[];
}) {
  const email = body.email?.trim().toLowerCase() || "";
  const displayName = body.displayName?.trim().slice(0, 120) || "";
  const role = APP_ROLES.includes(body.role as AppRole) ? body.role as AppRole : "Field Crew";
  const active = Boolean(body.active);
  const projectIds = [...new Set((body.projectIds ?? []).map(value => value.trim()).filter(Boolean))].slice(0, 500);
  return { email, displayName, role, active, projectIds };
}

async function replaceMemberships(email: string, projectIds: string[]) {
  const db = await getDb();
  await db.delete(projectMembers).where(eq(projectMembers.email, email));
  if (!projectIds.length) return;
  const validProjects = await db.select({ id: projects.id }).from(projects);
  const validIds = new Set(validProjects.map(project => project.id));
  const rows = projectIds.filter(id => validIds.has(id)).map(projectId => ({
    projectId,
    email,
    accessLevel: "Field",
  }));
  for (let index = 0; index < rows.length; index += 20) {
    await db.insert(projectMembers).values(rows.slice(index, index + 20));
  }
}

export async function GET() {
  try {
    const access = await requireOfficeAdmin();
    if (access.error) return access.error;
    await ensureProjectMemberships();
    const db = await getDb();
    const [userRows, projectRows, memberRows] = await Promise.all([
      db.select().from(users).orderBy(asc(users.displayName), asc(users.email)),
      db.select({
        id: projects.id,
        jobNumber: projects.jobNumber,
        name: projects.name,
        address: projects.address,
        status: projects.status,
      }).from(projects).orderBy(asc(projects.name)),
      db.select().from(projectMembers),
    ]);
    return Response.json({
      users: userRows.map(user => ({
        ...user,
        protectedOwner: user.email === BOOTSTRAP_OWNER_EMAIL,
        projectIds: memberRows.filter(row => row.email === user.email).map(row => row.projectId),
      })),
      projects: projectRows,
      roles: APP_ROLES,
      ownerEmail: BOOTSTRAP_OWNER_EMAIL,
      currentUserEmail: access.email,
    });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to load users" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const access = await requireOfficeAdmin();
    if (access.error) return access.error;
    await ensureProjectMemberships();
    const input = cleanInput(await request.json());
    if (!EMAIL_PATTERN.test(input.email)) return Response.json({ error: "Enter a valid work email" }, { status: 400 });
    if (!input.displayName) return Response.json({ error: "Enter the employee name" }, { status: 400 });
    const db = await getDb();
    const [existing] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
    if (existing) return Response.json({ error: "That user already exists" }, { status: 409 });
    const owner = input.email === BOOTSTRAP_OWNER_EMAIL;
    const [user] = await db.insert(users).values({
      email: input.email,
      displayName: input.displayName,
      role: owner ? "Office Admin" : input.role,
      active: owner ? true : input.active,
    }).returning();
    await replaceMemberships(input.email, input.projectIds);
    await db.delete(revokedUsers).where(eq(revokedUsers.email, input.email));
    await db.delete(userInvitations).where(eq(userInvitations.email, input.email));
    return Response.json({ user }, { status: 201 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to add user" }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const access = await requireOfficeAdmin();
    if (access.error) return access.error;
    await ensureProjectMemberships();
    const input = cleanInput(await request.json());
    if (!EMAIL_PATTERN.test(input.email)) return Response.json({ error: "A valid user email is required" }, { status: 400 });
    if (!input.displayName) return Response.json({ error: "Enter the employee name" }, { status: 400 });
    const db = await getDb();
    const [existing] = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
    if (!existing) return Response.json({ error: "User not found" }, { status: 404 });
    const owner = input.email === BOOTSTRAP_OWNER_EMAIL;
    const [user] = await db.update(users).set({
      displayName: input.displayName,
      role: owner ? "Office Admin" : input.role,
      active: owner ? true : input.active,
    }).where(eq(users.email, input.email)).returning();
    await replaceMemberships(input.email, owner ? [] : input.projectIds);
    return Response.json({ user });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to update user" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const access = await requireOfficeAdmin();
    if (access.error) return access.error;
    await ensureProjectMemberships();
    const body = await request.json() as { email?: string };
    const email = body.email?.trim().toLowerCase() || "";
    if (!EMAIL_PATTERN.test(email)) return Response.json({ error: "A valid user email is required" }, { status: 400 });
    if (email === BOOTSTRAP_OWNER_EMAIL) return Response.json({ error: "The protected owner cannot be removed" }, { status: 400 });
    if (email === access.email) return Response.json({ error: "You cannot remove your own RPM access" }, { status: 400 });
    const db = await getDb();
    const [existing] = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (!existing) return Response.json({ error: "User not found" }, { status: 404 });
    const revokedAt = new Date().toISOString();
    await db.insert(revokedUsers).values({
      email,
      displayName: existing.displayName,
      revokedBy: access.email,
      revokedAt,
    }).onConflictDoUpdate({
      target: revokedUsers.email,
      set: { displayName: existing.displayName, revokedBy: access.email, revokedAt },
    });
    await db.delete(projectMembers).where(eq(projectMembers.email, email));
    await db.delete(userInvitations).where(eq(userInvitations.email, email));
    await db.delete(users).where(eq(users.email, email));
    return Response.json({ email, displayName: existing.displayName, accessRevoked: true });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to remove user access" }, { status: 500 });
  }
}
