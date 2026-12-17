import { handleCorsPreflight, getCorsHeaders } from "../_shared/cors.ts";
import { errorResponse, sanitizeFilename } from "../_shared/security.ts";
import { authenticateRequest, getSupabaseAdmin, logActivity } from "../_shared/supabase.ts";

const BUCKET = "sharevault-files";

function getSafeContentType(mimeType: string, mode: string): string {
  const lower = mimeType.toLowerCase();
  // Never serve active web content (HTML, SVG, JS) as executable MIME types
  if (
    lower.includes("html") ||
    lower.includes("svg") ||
    lower.includes("javascript") ||
    lower.includes("ecmascript")
  ) {
    return "text/plain; charset=utf-8";
  }
  if (mode === "download") {
    return lower || "application/octet-stream";
  }
  return lower || "application/octet-stream";
}

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  const corsHeaders = getCorsHeaders(req);

  if (req.method !== "GET") {
    return errorResponse("Method not allowed", 405, corsHeaders);
  }

  try {
    const supabaseAdmin = getSupabaseAdmin();
    const { user, error: authError } = await authenticateRequest(req, supabaseAdmin);
    if (!user) {
      return errorResponse(authError ?? "Unauthorized", 401, corsHeaders);
    }

    const url = new URL(req.url);
    const fileId = url.searchParams.get("fileId")?.trim();
    const mode = url.searchParams.get("mode") === "download" ? "download" : "preview";

    if (!fileId) {
      return errorResponse("Missing fileId parameter", 400, corsHeaders);
    }

    const { data: file, error: fileErr } = await supabaseAdmin
      .from("files")
      .select("id, owner_id, name, mime_type, size_bytes, current_version_id, deleted_at")
      .eq("id", fileId)
      .maybeSingle();

    if (fileErr || !file) {
      return errorResponse("File not found", 404, corsHeaders);
    }

    if (file.deleted_at) {
      return errorResponse("File is in trash and cannot be accessed", 410, corsHeaders, "FILE_IN_TRASH");
    }

    let isAuthorized = file.owner_id === user.id;
    if (!isAuthorized) {
      const { data: perm } = await supabaseAdmin
        .from("file_permissions")
        .select("role")
        .eq("file_id", file.id)
        .eq("recipient_id", user.id)
        .maybeSingle();
      isAuthorized = perm?.role === "viewer" || perm?.role === "editor";
    }

    if (!isAuthorized) {
      return errorResponse("You do not have access to this file", 403, corsHeaders, "FORBIDDEN");
    }

    if (!file.current_version_id) {
      return errorResponse("File version not found", 404, corsHeaders);
    }

    const { data: version, error: versionErr } = await supabaseAdmin
      .from("file_versions")
      .select("storage_path, mime_type")
      .eq("id", file.current_version_id)
      .single();

    if (versionErr || !version) {
      return errorResponse("File version metadata missing", 404, corsHeaders);
    }

    const { data: blob, error: downloadErr } = await supabaseAdmin.storage
      .from(BUCKET)
      .download(version.storage_path);

    if (downloadErr || !blob) {
      return errorResponse("Failed to retrieve file content", 500, corsHeaders);
    }

    // Record recent access
    await supabaseAdmin.from("recent_files").upsert(
      {
        user_id: user.id,
        file_id: file.id,
        last_accessed_at: new Date().toISOString(),
      },
      { onConflict: "user_id,file_id" }
    );

    if (mode === "download") {
      await logActivity(supabaseAdmin, {
        fileId: file.id,
        actorId: user.id,
        action: "file_downloaded",
        metadata: { file_name: file.name },
      });
    }

    const safeName = sanitizeFilename(file.name).replace(/"/g, "'");
    const safeContentType = getSafeContentType(version.mime_type || file.mime_type, mode);
    const disposition = mode === "download" ? `attachment; filename="${safeName}"` : `inline; filename="${safeName}"`;

    return new Response(blob, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": safeContentType,
        "Content-Disposition": disposition,
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store, no-cache, must-revalidate",
        "Pragma": "no-cache",
      },
    });
  } catch (err) {
    console.error("file-content error:", err instanceof Error ? err.message : "unknown");
    return errorResponse("Internal server error", 500, corsHeaders);
  }
});
