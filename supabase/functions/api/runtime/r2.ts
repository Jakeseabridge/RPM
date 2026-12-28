// Stand-in for Cloudflare R2 (`env.BUCKET`) using the private Supabase Storage
// bucket "rpm-files". Supports the calls Frank's routes make: put, get, delete.
import { createClient } from "@supabase/supabase-js";

const BUCKET = "rpm-files";

function storage() {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) throw new Error("Supabase Storage is not configured for the RPM API");
  return createClient(url, key, { auth: { persistSession: false } }).storage.from(BUCKET);
}

type PutOptions = { httpMetadata?: { contentType?: string } };

export const r2 = {
  async put(key: string, value: ArrayBuffer | Uint8Array | Blob | ReadableStream | string, options?: PutOptions) {
    const contentType = options?.httpMetadata?.contentType ?? "application/octet-stream";
    const body = value instanceof ReadableStream ? await new Response(value).arrayBuffer() : value;
    const { error } = await storage().upload(key, body as ArrayBuffer, { contentType, upsert: true });
    if (error) throw new Error(`File upload failed: ${error.message}`);
    return { key };
  },

  async get(key: string) {
    const { data, error } = await storage().download(key);
    if (error || !data) return null;
    const contentType = data.type || "application/octet-stream";
    return {
      key,
      size: data.size,
      body: data.stream(),
      httpMetadata: { contentType },
      httpEtag: "",
      writeHttpMetadata(headers: Headers) {
        headers.set("content-type", contentType);
      },
      arrayBuffer: () => data.arrayBuffer(),
      text: () => data.text(),
      blob: async () => data,
    };
  },

  async delete(keys: string | string[]) {
    const list = Array.isArray(keys) ? keys : [keys];
    if (!list.length) return;
    const { error } = await storage().remove(list);
    if (error) throw new Error(`File delete failed: ${error.message}`);
  },
};
