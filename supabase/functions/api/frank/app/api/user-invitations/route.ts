import { and, eq } from "drizzle-orm";
import { getChatGPTUser } from "../../chatgpt-auth.ts";
import { getDb } from "../../../db/index.ts";
import { revokedUsers, userInvitations, users } from "../../../db/schema.ts";
import { requireOfficeAdmin } from "../../../lib/server-auth.ts";

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

function randomToken(bytes = 24) {
  const values = crypto.getRandomValues(new Uint8Array(bytes));
  let binary = "";
  for (const value of values) binary += String.fromCharCode(value);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

function invitationCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const values = crypto.getRandomValues(new Uint8Array(8));
  const code = Array.from(values, value => alphabet[value % alphabet.length]).join("");
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export async function POST(request: Request) {
  try {
    const body = await request.json() as { action?: string; email?: string; token?: string };
    if (body.action === "create") {
      const access = await requireOfficeAdmin();
      if (access.error) return access.error;
      const email = body.email?.trim().toLowerCase() || "";
      const db = await getDb();
      const [employee] = await db.select().from(users).where(eq(users.email, email)).limit(1);
      if (!employee) return Response.json({ error: "Add this employee before creating an invitation" }, { status: 404 });

      const token = randomToken();
      const tokenHash = await sha256(token);
      const code = invitationCode();
      const expiresAt = new Date(Date.now() + INVITATION_LIFETIME_MS).toISOString();
      await db.insert(userInvitations).values({
        email,
        tokenHash,
        invitationCode: code,
        expiresAt,
        createdBy: access.email,
        usedAt: "",
      }).onConflictDoUpdate({
        target: userInvitations.email,
        set: { tokenHash, invitationCode: code, expiresAt, createdBy: access.email, createdAt: new Date().toISOString(), usedAt: "" },
      });
      return Response.json({
        email,
        displayName: employee.displayName,
        role: employee.role,
        token,
        invitationCode: code,
        expiresAt,
      });
    }

    if (body.action === "accept") {
      const identity = await getChatGPTUser();
      if (!identity) return Response.json({ error: "Sign in with the invited ChatGPT work account to accept this invitation" }, { status: 401 });
      const token = body.token?.trim() || "";
      if (token.length < 24) return Response.json({ error: "This invitation link is invalid" }, { status: 400 });

      const db = await getDb();
      const tokenHash = await sha256(token);
      const [invitation] = await db.select().from(userInvitations).where(and(
        eq(userInvitations.tokenHash, tokenHash),
        eq(userInvitations.usedAt, ""),
      )).limit(1);
      if (!invitation) return Response.json({ error: "This invitation has already been used or is no longer valid" }, { status: 410 });
      if (new Date(invitation.expiresAt).getTime() <= Date.now()) {
        return Response.json({ error: "This invitation has expired. Ask an RPM administrator to send a new one." }, { status: 410 });
      }

      const signedInEmail = identity.email.trim().toLowerCase();
      if (signedInEmail !== invitation.email) {
        return Response.json({
          error: `This invitation is for ${invitation.email}. Sign out and use that exact work email.`,
        }, { status: 403 });
      }
      const [[employee], [revocation]] = await Promise.all([
        db.select().from(users).where(eq(users.email, invitation.email)).limit(1),
        db.select().from(revokedUsers).where(eq(revokedUsers.email, invitation.email)).limit(1),
      ]);
      if (!employee || revocation) return Response.json({ error: "This employee no longer has approved RPM access" }, { status: 403 });

      const usedAt = new Date().toISOString();
      const [activated] = await db.update(users).set({ active: true }).where(eq(users.email, invitation.email)).returning();
      await db.update(userInvitations).set({ usedAt }).where(eq(userInvitations.email, invitation.email));
      return Response.json({
        activated: true,
        email: activated.email,
        displayName: activated.displayName,
        role: activated.role,
      });
    }

    return Response.json({ error: "Unsupported invitation action" }, { status: 400 });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to process invitation" }, { status: 500 });
  }
}
