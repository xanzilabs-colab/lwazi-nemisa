import path from "node:path";
import { randomUUID } from "node:crypto";
import { authenticateRequest } from "@/lib/serverAuth";

export const runtime = "nodejs";
const KEYS = [
  "id", "passport", "matric_certificate", "results", "transcript", "school_report",
  "income", "address", "cv", "acceptance", "certificate", "parent1_id", "parent2_id", "other",
] as const;
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const TYPES: Record<string, { mime: string; valid: (bytes: Uint8Array) => boolean }> = {
  ".pdf": { mime: "application/pdf", valid: (bytes) => String.fromCharCode(...bytes.slice(0, 5)) === "%PDF-" },
  ".jpg": { mime: "image/jpeg", valid: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  ".jpeg": { mime: "image/jpeg", valid: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff },
  ".png": { mime: "image/png", valid: (bytes) => bytes[0] === 0x89 && String.fromCharCode(...bytes.slice(1, 4)) === "PNG" },
};

interface DocumentRow {
  document_key: string;
  storage_path: string;
  file_name: string;
  file_size: number;
  mime_type: string | null;
  verification_status: string | null;
  created_at: string;
  updated_at: string;
}

export async function GET(req: Request) {
  const auth = await authenticateRequest(req);
  if (!auth) return Response.json({ error: "Sign in to access your private document vault." }, { status: 401 });
  const url = new URL(req.url);
  const key = url.searchParams.get("key");
  if (key) {
    if (!KEYS.includes(key as typeof KEYS[number])) return Response.json({ error: "Unknown document category." }, { status: 400 });
    const { data: row, error } = await auth.client.from("application_documents")
      .select("storage_path,file_name").eq("user_id", auth.user.id).eq("document_key", key).maybeSingle();
    if (error) return Response.json({ error: "Could not load the requested document." }, { status: 500 });
    if (!row) return Response.json({ error: "Document not found." }, { status: 404 });
    const { data, error: signedUrlError } = await auth.client.storage.from("lwazi-vault")
      .createSignedUrl(row.storage_path, 120, { download: url.searchParams.get("download") === "1" ? row.file_name : false });
    if (signedUrlError || !data?.signedUrl) return Response.json({ error: "Could not create a private document link." }, { status: 500 });
    return Response.json({ url: data.signedUrl });
  }

  const { data, error } = await auth.client.from("application_documents")
    .select("document_key,storage_path,file_name,file_size,mime_type,verification_status,created_at,updated_at")
    .eq("user_id", auth.user.id);
  if (error) return Response.json({ error: "Could not list your private documents." }, { status: 500 });
  const output: Record<string, Omit<DocumentRow, "document_key" | "storage_path"> & { name: string; size: number }> = {};
  for (const row of (data ?? []) as DocumentRow[]) {
    if (KEYS.includes(row.document_key as typeof KEYS[number])) {
      output[row.document_key] = {
        name: row.file_name,
        size: row.file_size,
        file_name: row.file_name,
        file_size: row.file_size,
        mime_type: row.mime_type,
        verification_status: row.verification_status,
        created_at: row.created_at,
        updated_at: row.updated_at,
      };
    }
  }
  return Response.json(output);
}

export async function POST(req: Request) {
  const auth = await authenticateRequest(req);
  if (!auth) return Response.json({ error: "Sign in to upload to your private document vault." }, { status: 401 });
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return Response.json({ error: "Upload form could not be read." }, { status: 400 });
  }
  const key = String(form.get("key") ?? "");
  const file = form.get("file");
  if (!KEYS.includes(key as typeof KEYS[number]) || !(file instanceof File)) {
    return Response.json({ error: "Choose a supported document category and file." }, { status: 400 });
  }
  if (file.size < 1 || file.size > MAX_FILE_SIZE) {
    return Response.json({ error: "Choose a non-empty PDF, JPG or PNG up to 10 MB." }, { status: 413 });
  }
  const extension = path.extname(file.name).toLowerCase();
  const fileType = TYPES[extension];
  if (!fileType || (file.type && file.type !== fileType.mime)) {
    return Response.json({ error: "Use a valid PDF, JPG, JPEG or PNG document." }, { status: 415 });
  }
  const contents = await file.arrayBuffer();
  if (!fileType.valid(new Uint8Array(contents))) return Response.json({ error: "The file content does not match its file type." }, { status: 415 });

  const { data: existing, error: existingError } = await auth.client.from("application_documents")
    .select("storage_path").eq("user_id", auth.user.id).eq("document_key", key).maybeSingle();
  if (existingError) return Response.json({ error: "Could not check the existing document." }, { status: 500 });

  const storagePath = `${auth.user.id}/${key}-${randomUUID()}${extension}`;
  const { error: uploadError } = await auth.client.storage.from("lwazi-vault").upload(storagePath, contents, {
    contentType: fileType.mime,
    upsert: false,
  });
  if (uploadError) return Response.json({ error: "Could not upload the document to private storage." }, { status: 502 });

  const { error: metadataError } = await auth.client.from("application_documents").upsert({
    user_id: auth.user.id,
    document_key: key,
    storage_path: storagePath,
    file_name: file.name.slice(0, 255),
    file_size: file.size,
    mime_type: fileType.mime,
    verification_status: "not_checked",
    updated_at: new Date().toISOString(),
  }, { onConflict: "user_id,document_key" });
  if (metadataError) {
    await auth.client.storage.from("lwazi-vault").remove([storagePath]);
    return Response.json({ error: "The file was uploaded but its private record could not be saved." }, { status: 500 });
  }

  let cleanupWarning: string | undefined;
  if (existing?.storage_path && existing.storage_path !== storagePath) {
    const { error } = await auth.client.storage.from("lwazi-vault").remove([existing.storage_path]);
    if (error) cleanupWarning = "The new document is saved, but an older copy could not be cleaned up.";
  }
  return Response.json({ ok: true, cleanupWarning });
}

export async function DELETE(req: Request) {
  const key = new URL(req.url).searchParams.get("key") || "";
  const auth = await authenticateRequest(req);
  if (!auth) return Response.json({ error: "Sign in to manage your private document vault." }, { status: 401 });
  if (key !== "all" && !KEYS.includes(key as typeof KEYS[number])) {
    return Response.json({ error: "Unknown document category." }, { status: 400 });
  }

  const query = auth.client.from("application_documents").select("document_key,storage_path").eq("user_id", auth.user.id);
  const { data: rows, error: listError } = key === "all" ? await query : await query.eq("document_key", key);
  if (listError) return Response.json({ error: "Could not find the private document to remove." }, { status: 500 });
  const paths = (rows ?? []).map((row) => row.storage_path as string);
  const { data: legacyFiles, error: storageListError } = await auth.client.storage.from("lwazi-vault").list(auth.user.id, { limit: 100 });
  if (storageListError) return Response.json({ error: "Could not access the private document vault." }, { status: 500 });
  const legacyPaths = (legacyFiles ?? [])
    .filter((file) => key === "all" || file.name.startsWith(`${key}.`))
    .map((file) => `${auth.user.id}/${file.name}`);
  const removePaths = [...new Set([...paths, ...legacyPaths])];
  if (removePaths.length) {
    const { error } = await auth.client.storage.from("lwazi-vault").remove(removePaths);
    if (error) return Response.json({ error: "Could not delete the private document." }, { status: 500 });
  }
  const deletion = auth.client.from("application_documents").delete().eq("user_id", auth.user.id);
  const { error } = key === "all" ? await deletion : await deletion.eq("document_key", key);
  if (error) return Response.json({ error: "The file was deleted, but its saved record could not be removed." }, { status: 500 });
  return Response.json({ ok: true });
}
