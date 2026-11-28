import { authenticateRequest } from "@/lib/serverAuth";
import { parseApplicationProfile } from "@/lib/cloudData";
import { getApplyStartReadiness } from "@/lib/apply/readiness";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const auth = await authenticateRequest(req);
  if (!auth) return Response.json({ error: "Sign in before starting an application." }, { status: 401 });

  const [profileResult, documentsResult] = await Promise.all([
    auth.client.from("profiles").select("application_profile").eq("user_id", auth.user.id).maybeSingle(),
    auth.client.from("application_documents").select("document_key,storage_path").eq("user_id", auth.user.id),
  ]);
  if (profileResult.error || documentsResult.error) {
    return Response.json({ error: "Could not check your saved application details and ID document." }, { status: 500 });
  }

  const profile = parseApplicationProfile(profileResult.data?.application_profile);
  const documents = (documentsResult.data ?? []).map((document) => document.document_key);
  const idDocument = (documentsResult.data ?? []).find((document) => document.document_key === "id");
  if (idDocument) {
    if (!idDocument.storage_path) {
      documents.splice(documents.indexOf("id"), 1);
    } else {
      const { error } = await auth.client.storage.from("lwazi-vault").createSignedUrl(idDocument.storage_path, 30);
      if (error) documents.splice(documents.indexOf("id"), 1);
    }
  }
  const readiness = getApplyStartReadiness(
    profile,
    documents,
  );
  const available = process.env.APPLY_ENABLED === "true" && !process.env.VERCEL;
  return Response.json({
    ready: readiness.ready && available,
    missing: readiness.missing,
    available,
    availabilityMessage: available ? "" : "Assisted Apply is available only on the configured local browser machine.",
    profileUrl: "/profile/personal-information/",
  });
}
