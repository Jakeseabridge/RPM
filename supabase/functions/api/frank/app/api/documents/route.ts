import { desc, eq } from "drizzle-orm";
import { getD1, getDb, getR2 } from "../../../db/index.ts";
import { documents } from "../../../db/schema.ts";
import { isManagerRole } from "../../../lib/access-policy.ts";
import { requireAppUser, requireProjectAccess } from "../../../lib/server-auth.ts";

const CATEGORIES = ["Estimate", "Change Order", "Billing", "Purchase Order", "Statement of Work (SOW)", "Material Receipt", "Subcontractor Bid", "Contract", "Photo", "Other"];
const MAX_FILE_SIZE = 50 * 1024 * 1024;
let documentsReady: Promise<void> | null = null;

async function ensureDocumentsTable() {
  if (documentsReady) return documentsReady;
  documentsReady = (async () => {
    const d1 = await getD1();
    await d1.batch([
      d1.prepare(`CREATE TABLE IF NOT EXISTS documents (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL,
        category TEXT NOT NULL,
        title TEXT NOT NULL,
        file_name TEXT NOT NULL,
        storage_key TEXT NOT NULL,
        content_type TEXT DEFAULT 'application/octet-stream' NOT NULL,
        size INTEGER DEFAULT 0 NOT NULL,
        uploaded_by TEXT NOT NULL,
        uploaded_at TEXT DEFAULT CURRENT_TIMESTAMP NOT NULL,
        FOREIGN KEY (project_id) REFERENCES projects(id)
      )`),
      d1.prepare("CREATE INDEX IF NOT EXISTS documents_project_idx ON documents (project_id)"),
      d1.prepare(`CREATE TABLE IF NOT EXISTS scope_imports (
        id TEXT PRIMARY KEY NOT NULL,
        project_id TEXT NOT NULL,
        document_id TEXT NOT NULL UNIQUE,
        import_type TEXT NOT NULL,
        replacement_cost REAL NOT NULL DEFAULT 0,
        actual_cash_value REAL NOT NULL DEFAULT 0,
        item_count INTEGER NOT NULL DEFAULT 0,
        imported_by TEXT NOT NULL,
        imported_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
        FOREIGN KEY (document_id) REFERENCES documents(id) ON DELETE CASCADE
      )`),
      d1.prepare("CREATE INDEX IF NOT EXISTS scope_imports_project_idx ON scope_imports (project_id, import_type)"),
    ]);
  })().catch(error => {
    documentsReady = null;
    throw error;
  });
  return documentsReady;
}

function safeFileName(value: string) {
  return value.replace(/[\r\n"]/g, "").replace(/[^a-zA-Z0-9._() -]/g, "_").slice(0, 180) || "document";
}

function previewContentType(contentType: string, fileName: string) {
  if (contentType === "application/pdf" || ["image/jpeg", "image/png", "image/gif", "image/webp"].includes(contentType)) return contentType;
  const extension = fileName.toLowerCase().split(".").pop();
  return ({ pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp" } as Record<string,string>)[extension ?? ""] ?? "";
}

export async function GET(request: Request) {
  try {
    const user = await requireAppUser();
    if (user.error) return user.error;
    await ensureDocumentsTable();
    const db = await getDb();
    const url = new URL(request.url);
    const documentId = url.searchParams.get("id");
    if (documentId) {
      const [document] = await db.select().from(documents).where(eq(documents.id, documentId)).limit(1);
      if (!document) return Response.json({ error: "Document not found" }, { status: 404 });
      const access = await requireProjectAccess(document.projectId);
      if (access.error) return access.error;
      const bucket = await getR2();
      const object = await bucket.get(document.storageKey);
      if (!object) return Response.json({ error: "Stored file not found" }, { status: 404 });
      const inlineContentType = previewContentType(document.contentType, document.fileName);
      const viewInline = url.searchParams.get("mode") === "view" && Boolean(inlineContentType);
      return new Response(object.body, {
        headers: {
          "content-type": viewInline ? inlineContentType : document.contentType,
          "content-length": String(document.size),
          "content-disposition": `${viewInline ? "inline" : "attachment"}; filename="${safeFileName(document.fileName)}"`,
          "cache-control": "private, no-store",
          "x-content-type-options": "nosniff",
        },
      });
    }
    const projectId = url.searchParams.get("projectId");
    if (!projectId) return Response.json({ error: "Project id is required" }, { status: 400 });
    const access = await requireProjectAccess(projectId);
    if (access.error) return access.error;
    const rows = await db.select().from(documents).where(eq(documents.projectId, projectId)).orderBy(desc(documents.uploadedAt));
    const d1 = await getD1();
    const importedResult = await d1.prepare("SELECT document_id AS documentId FROM scope_imports WHERE project_id = ?").bind(projectId).all();
    const imported = new Set(((importedResult.results ?? []) as unknown as Array<{ documentId: string }>).map(row => row.documentId));
    return Response.json({ documents: rows.map(document => ({ ...document, scopeImported: imported.has(document.id) })) });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to load documents" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAppUser();
    if (user.error) return user.error;
    await ensureDocumentsTable();
    const formData = await request.formData();
    const projectId = String(formData.get("projectId") ?? "").trim();
    const requestedCategory = String(formData.get("category") ?? "Other").trim();
    const category = CATEGORIES.includes(requestedCategory) ? requestedCategory : "Other";
    const file = formData.get("file");
    if (!projectId) return Response.json({ error: "Project id is required" }, { status: 400 });
    if (!(file instanceof File) || !file.size) return Response.json({ error: "Choose a document to upload" }, { status: 400 });
    if (file.size > MAX_FILE_SIZE) return Response.json({ error: "Documents must be 50 MB or smaller" }, { status: 400 });
    const access = await requireProjectAccess(projectId);
    if (access.error) return access.error;
    const db = await getDb();
    const id = crypto.randomUUID();
    const cleanName = safeFileName(file.name);
    const title = String(formData.get("title") ?? "").trim() || cleanName.replace(/\.[^.]+$/, "");
    const storageKey = `projects/${projectId}/${id}/${cleanName}`;
    const contentType = file.type || previewContentType("", cleanName) || "application/octet-stream";
    const bucket = await getR2();
    await bucket.put(storageKey, file.stream(), {
      httpMetadata: { contentType },
      customMetadata: { projectId, category, uploadedBy: user.email },
    });
    try {
      const [document] = await db.insert(documents).values({
        id, projectId, category, title, fileName: cleanName, storageKey,
        contentType, size: file.size, uploadedBy: user.email,
      }).returning();
      return Response.json({ document }, { status: 201 });
    } catch (error) {
      await bucket.delete(storageKey);
      throw error;
    }
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to upload document" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await requireAppUser();
    if (user.error) return user.error;
    if (!isManagerRole(user.profile.role)) return Response.json({ error: "Your role cannot delete documents" }, { status: 403 });
    await ensureDocumentsTable();
    const body = await request.json() as { id?: string };
    if (!body.id) return Response.json({ error: "Document id is required" }, { status: 400 });
    const db = await getDb();
    const [document] = await db.select().from(documents).where(eq(documents.id, body.id)).limit(1);
    if (!document) return Response.json({ error: "Document not found" }, { status: 404 });
    const access = await requireProjectAccess(document.projectId);
    if (access.error) return access.error;
    const d1 = await getD1();
    const linkedImport = await d1.prepare("SELECT import_type AS importType FROM scope_imports WHERE document_id = ?").bind(document.id).first<{ importType: string }>();
    if (linkedImport) return Response.json({ error: `This ${linkedImport.importType.toLowerCase()} is linked to project scope and cannot be deleted from Documents.` }, { status: 409 });
    const bucket = await getR2();
    await bucket.delete(document.storageKey);
    await db.delete(documents).where(eq(documents.id, document.id));
    return Response.json({ deleted: document.id });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Unable to delete document" }, { status: 500 });
  }
}
