import { requireSupabase } from "./supabase.js";

export async function signIn(email, password) {
  const client = requireSupabase();
  const { data, error } = await client.auth.signInWithPassword({ email, password });

  if (error) throw error;
  return data.session;
}

export async function signOut() {
  const client = requireSupabase();
  const { error } = await client.auth.signOut();
  if (error) throw error;
}

export async function getSession() {
  const client = requireSupabase();
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  return data.session;
}

export function onAuthStateChange(callback) {
  const client = requireSupabase();
  const { data } = client.auth.onAuthStateChange((event, session) => {
    callback(event, session);
  });

  return () => data.subscription.unsubscribe();
}

export async function loadUserContext(session) {
  if (!session?.user) return null;

  const client = requireSupabase();
  const userId = session.user.id;
  const [profileResult, membershipResult] = await Promise.all([
    client
      .from("profiles")
      .select("id, display_name, phone, avatar_url, active")
      .eq("id", userId)
      .maybeSingle(),
    client
      .from("organization_members")
      .select("organization_id, role, active, organizations(id, name, weekly_field_report_target, timezone)")
      .eq("user_id", userId)
      .eq("active", true)
      .limit(1)
      .maybeSingle(),
  ]);

  if (profileResult.error) throw profileResult.error;
  if (membershipResult.error) throw membershipResult.error;

  const profile = profileResult.data;
  const membership = membershipResult.data;
  const organization = Array.isArray(membership?.organizations)
    ? membership.organizations[0]
    : membership?.organizations;

  if (!profile?.active || !membership?.active || !organization) {
    return null;
  }

  const displayName = profile.display_name?.trim() || session.user.email || "RPM User";

  return {
    user: session.user,
    profile: { ...profile, display_name: displayName },
    membership,
    organization,
  };
}
