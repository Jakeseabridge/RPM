import { createClient } from "@supabase/supabase-js";

export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? "").trim();
export const SUPABASE_PUBLISHABLE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ?? "").trim();

export const configurationError = !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY
  ? "RPM is not configured: set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY."
  : null;

// Publishable key only: it is meant for browsers. Access is enforced by the
// RPM API and the database's row-level security.
export const supabase = createClient(SUPABASE_URL || "https://invalid.local", SUPABASE_PUBLISHABLE_KEY || "missing", {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
});
