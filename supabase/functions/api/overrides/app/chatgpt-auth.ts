// Supabase replacement for Frank's ChatGPT sign-in helper. Same exports, same
// shapes; the identity now comes from the signed-in Supabase user.
import { currentIdentity } from "../../runtime/context.ts";

export type ChatGPTUser = {
  displayName: string;
  email: string;
  fullName: string | null;
};

export async function getChatGPTUser(): Promise<ChatGPTUser | null> {
  return currentIdentity();
}

export async function requireChatGPTUser(_returnTo: string): Promise<ChatGPTUser> {
  const user = currentIdentity();
  if (!user) throw new Response(JSON.stringify({ error: "Sign in required" }), { status: 401 });
  return user;
}

export function chatGPTSignInPath(_returnTo: string): string {
  return "/";
}

export function chatGPTSignOutPath(_returnTo = "/"): string {
  return "/";
}
