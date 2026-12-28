// Connects Frank's screens to Supabase without editing them:
//  * fetch("/api/...")        -> the RPM Supabase Edge Function, with the user's sign-in token
//  * <a href="/api/...">       -> downloaded through the same function, then opened/saved
//  * <img src="/api/...">      -> loaded through the function as a private blob
//  * "/rhino-restores-logo.png"-> prefixed with the GitHub Pages base path (/RPM/)
//  * "/signout-with-chatgpt"   -> Supabase sign-out
import { supabase, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "./supabase";

const BASE = import.meta.env.BASE_URL.replace(/\/$/, ""); // "" locally, "/RPM" on Pages
// Local development only: talk to a locally running API as a test user.
// import.meta.env.DEV is false in every production build, so this never ships.
export const LOCAL_TEST_EMAIL: string | null =
  import.meta.env.DEV && import.meta.env.VITE_RPM_LOCAL_API ? (import.meta.env.VITE_RPM_TEST_EMAIL ?? null) : null;
const FUNCTION_URL = LOCAL_TEST_EMAIL ? String(import.meta.env.VITE_RPM_LOCAL_API) : `${SUPABASE_URL}/functions/v1/api`;
const realFetch = window.fetch.bind(window);

function apiPath(raw: string): string | null {
  let path = raw;
  if (path.startsWith(window.location.origin)) path = path.slice(window.location.origin.length);
  if (BASE && path.startsWith(`${BASE}/api/`)) path = path.slice(BASE.length);
  return path.startsWith("/api/") ? path : null;
}

async function authHeaders(extra?: HeadersInit) {
  const headers = new Headers(extra);
  if (LOCAL_TEST_EMAIL) {
    headers.set("x-rpm-test-email", LOCAL_TEST_EMAIL);
    return headers;
  }
  const { data } = await supabase.auth.getSession();
  if (data.session) headers.set("authorization", `Bearer ${data.session.access_token}`);
  headers.set("apikey", SUPABASE_PUBLISHABLE_KEY);
  return headers;
}

export async function apiFetch(path: string, init: RequestInit = {}) {
  return realFetch(`${FUNCTION_URL}${path.slice(4)}`, { ...init, headers: await authHeaders(init.headers) });
}

async function bridgedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const path = apiPath(raw);
  if (!path) return realFetch(input, init);
  if (input instanceof Request) {
    const body = init?.body ?? (["GET", "HEAD"].includes(input.method) ? undefined : await input.clone().arrayBuffer());
    return apiFetch(path, { method: input.method, ...init, body, headers: init?.headers ?? input.headers });
  }
  return apiFetch(path, init);
}

// --- private files shown in <img>/<iframe> -------------------------------
const blobCache = new Map<string, Promise<string>>();
function blobUrlFor(path: string) {
  let pending = blobCache.get(path);
  if (!pending) {
    pending = apiFetch(path).then(async res => {
      if (!res.ok) throw new Error(`File request failed (${res.status})`);
      return URL.createObjectURL(await res.blob());
    });
    blobCache.set(path, pending);
    pending.catch(() => blobCache.delete(path));
  }
  return pending;
}

const MEDIA = "img[src], iframe[src], embed[src], source[src], video[src], object[data]";
function fixElement(el: Element) {
  const attr = el.tagName === "OBJECT" ? "data" : "src";
  const value = el.getAttribute(attr);
  if (!value) return;
  const path = apiPath(value);
  if (path) {
    el.setAttribute(attr, "data:,");
    void blobUrlFor(path).then(url => el.setAttribute(attr, url)).catch(() => el.setAttribute("alt", "File unavailable"));
  } else if (BASE && value.startsWith("/") && !value.startsWith("//") && !value.startsWith(`${BASE}/`)) {
    el.setAttribute(attr, `${BASE}${value}`);
  }
}

function watchMedia() {
  document.querySelectorAll(MEDIA).forEach(fixElement);
  new MutationObserver(records => {
    for (const r of records) {
      if (r.type === "attributes") fixElement(r.target as Element);
      r.addedNodes.forEach(node => {
        if (!(node instanceof Element)) return;
        if (node.matches(MEDIA)) fixElement(node);
        node.querySelectorAll?.(MEDIA).forEach(fixElement);
      });
    }
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["src", "data"] });
}

// --- links: downloads, PDF reports, sign-out -------------------------------
function watchLinks() {
  document.addEventListener("click", event => {
    const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!link || event.defaultPrevented || event.button !== 0) return;
    const href = link.getAttribute("href") ?? "";

    if (href.startsWith("/signout-with-chatgpt")) {
      event.preventDefault();
      void supabase.auth.signOut().then(() => window.location.assign(`${BASE}/`));
      return;
    }

    const path = apiPath(href);
    if (!path) return;
    event.preventDefault();
    const download = link.hasAttribute("download") ? link.getAttribute("download") || "rpm-file" : null;
    const tab = download ? null : window.open("", "_blank"); // open now so pop-up blockers allow it
    void apiFetch(path).then(async res => {
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Request failed (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      if (download) {
        const a = Object.assign(document.createElement("a"), { href: url, download });
        document.body.append(a);
        a.click();
        a.remove();
      } else if (tab) tab.location.href = url;
      else window.location.href = url;
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    }).catch(error => {
      tab?.close();
      alert(error instanceof Error ? error.message : "That file could not be opened.");
    });
  }, true);
}

export function installApiBridge() {
  window.fetch = bridgedFetch as typeof window.fetch;
  watchMedia();
  watchLinks();
}
