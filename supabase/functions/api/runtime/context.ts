// Per-request context: lets Frank's `headers()` and `getChatGPTUser()` calls
// read the current request, the way Next.js did on Cloudflare.
import { AsyncLocalStorage } from "node:async_hooks";

export type RpmIdentity = { email: string; displayName: string; fullName: string | null };

type Ctx = { request: Request; identity: RpmIdentity | null };

export const requestContext = new AsyncLocalStorage<Ctx>();

export function currentRequest() {
  return requestContext.getStore()?.request ?? null;
}

export function currentIdentity() {
  return requestContext.getStore()?.identity ?? null;
}
