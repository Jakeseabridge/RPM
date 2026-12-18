// RPM API: runs Frank's RPM Sites /api routes as one Supabase Edge Function.
//   https://<project>.supabase.co/functions/v1/api/<route>?...
// The website sends the signed-in user's Supabase token; this function turns it
// into the same "identity" Frank's routes got from ChatGPT sign-in.
import { createClient } from "@supabase/supabase-js";
import { requestContext, type RpmIdentity } from "./runtime/context.ts";
import { pg } from "./runtime/pg.ts";

import * as arAging from "./frank/app/api/ar-aging/route.ts";
import * as arAgingReport from "./frank/app/api/ar-aging-report/route.ts";
import * as currentJobs from "./frank/app/api/current-jobs/route.ts";
import * as dailyReports from "./frank/app/api/daily-reports/route.ts";
import * as documents from "./frank/app/api/documents/route.ts";
import * as externalPortal from "./frank/app/api/external-portal/route.ts";
import * as importBoard from "./frank/app/api/import-board/route.ts";
import * as materialsReport from "./frank/app/api/materials-report/route.ts";
import * as milestones from "./frank/app/api/milestones/route.ts";
import * as projectBilling from "./frank/app/api/project-billing/route.ts";
import * as projectCosts from "./frank/app/api/project-costs/route.ts";
import * as projectPortals from "./frank/app/api/project-portals/route.ts";
import * as rhinoAi from "./frank/app/api/rhino-ai/route.ts";
import * as rpms from "./frank/app/api/rpms/route.ts";
import * as scheduleBoard from "./frank/app/api/schedule-board/route.ts";
import * as scheduleReport from "./frank/app/api/schedule-report/route.ts";
import * as scopeImports from "./frank/app/api/scope-imports/route.ts";
import * as statistics from "./frank/app/api/statistics/route.ts";
import * as userInvitations from "./frank/app/api/user-invitations/route.ts";
import * as users from "./frank/app/api/users/route.ts";

type Handler = (request: Request) => Promise<Response> | Response;
type RouteModule = Partial<Record<"GET" | "POST" | "PATCH" | "PUT" | "DELETE", Handler>>;

const ROUTES: Record<string, RouteModule> = {
  "ar-aging": arAging,
  "ar-aging-report": arAgingReport,
  "current-jobs": currentJobs,
  "daily-reports": dailyReports,
  "documents": documents,
  "external-portal": externalPortal,
  "import-board": importBoard,
  "materials-report": materialsReport,
  "milestones": milestones,
  "project-billing": projectBilling,
  "project-costs": projectCosts,
  "project-portals": projectPortals,
  "rhino-ai": rhinoAi,
  "rpms": rpms,
  "schedule-board": scheduleBoard,
  "schedule-report": scheduleReport,
  "scope-imports": scopeImports,
  "statistics": statistics,
  "user-invitations": userInvitations,
  "users": users,
};

// Only the RPM website may call this from a browser.
const ALLOWED_ORIGINS = (Deno.env.get("RPM_ALLOWED_ORIGINS") ??
  "https://jakeseabridge.github.io,http://localhost:5173,http://localhost:4173").split(",");

function corsHeaders(request: Request) {
  const origin = request.headers.get("origin") ?? "";
  return {
    "access-control-allow-origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "access-control-allow-headers": "authorization, x-client-info, apikey, content-type, x-rpm-test-email",
    "access-control-allow-methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "access-control-expose-headers": "content-disposition, content-type",
    "vary": "origin",
  };
}

async function identityFrom(request: Request): Promise<RpmIdentity | null> {
  // Local test runs only (never set on Supabase): sign in as x-rpm-test-email.
  if (Deno.env.get("RPM_LOCAL_TEST") === "1" && !Deno.env.get("SUPABASE_URL")) {
    const email = request.headers.get("x-rpm-test-email")?.toLowerCase();
    if (!email) return null;
    const [row] = await pg()`select display_name from public.users where email = ${email}`;
    return { email, displayName: String(row?.display_name ?? email), fullName: null };
  }
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !anon) return null;
  const { data, error } = await createClient(url, anon, { auth: { persistSession: false } }).auth.getUser(token);
  if (error || !data.user?.email) return null;
  const email = data.user.email.trim().toLowerCase();
  const metaName = String(data.user.user_metadata?.full_name ?? data.user.user_metadata?.name ?? "").trim();
  // Keep the name an Office Admin set in RPM; Frank's code overwrites the
  // stored name with the sign-in name on every request.
  let displayName = metaName;
  if (!displayName) {
    const [row] = await pg()`select display_name from public.users where email = ${email}`;
    displayName = String(row?.display_name ?? "") || email;
  }
  return { email, displayName, fullName: metaName || null };
}

Deno.serve(async (request) => {
  const cors = corsHeaders(request);
  if (request.method === "OPTIONS") return new Response("ok", { headers: cors });

  const url = new URL(request.url);
  const name = url.pathname.replace(/^.*?\/api\/?/, "").replace(/^\/+|\/+$/g, "").split("/")[0];
  const handler = ROUTES[name]?.[request.method as keyof RouteModule];
  if (!handler) {
    return Response.json({ error: `Unknown RPM API route: ${request.method} /api/${name}` }, { status: 404, headers: cors });
  }

  // Frank's handlers read the URL path "/api/<route>"; give them that shape.
  const forwarded = new Request(new URL(`/api/${name}${url.search}`, "https://rpm.local"), request);

  try {
    const identity = await identityFrom(request);
    const response = await requestContext.run({ request: forwarded, identity }, () => handler(forwarded));
    const headers = new Headers(response.headers);
    for (const [k, v] of Object.entries(cors)) headers.set(k, v);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  } catch (error) {
    if (error instanceof Response) {
      const headers = new Headers(error.headers);
      for (const [k, v] of Object.entries(cors)) headers.set(k, v);
      return new Response(error.body, { status: error.status, headers });
    }
    console.error(`RPM API ${request.method} /api/${name} failed`, error);
    return Response.json({ error: "The RPM server hit an error. Try again, and tell an admin if it keeps happening." },
      { status: 500, headers: cors });
  }
});
