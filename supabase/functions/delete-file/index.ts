import { handleCorsPreflight, getCorsHeaders } from "../_shared/cors.ts";
import { errorResponse, jsonResponse } from "../_shared/security.ts";
import { authenticateRequest, getSupabaseAdmin, logActivity } from "../_shared/supabase.ts";

const BUCKET = "sharevault-files";

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  const corsHeaders = getCorsHeaders(req);

  if (req.method !== "POST") {
    return errorResponse("Method not allowed", 405, corsHeaders);
  }

  try {
    const supabaseAdmin = getSupabaseAdmin();
    const { user, error: authError } = await authenticateRequest(req, supabaseAdmin);
    if (!user) {
      return errorResponse(authError ?? "Unauthorized", 401, corsHeaders);
    }

    const body = await req.json();
    const action = body?.action as string | undefined;
    const fileId = typeof body?.fileId === "string" ? body.fileId.trim() : "";

    if (!fileId || !action) {
      return errorResponse("Missing action or fileId", 400, corsHeaders);
    }

    const { data: file } = await supabaseAdmin
      .from("files")
      .select("id, owner_id, name, deleted_at")
      .eq("id", fileId)
      .maybeSingle();

    if (!file) {
      return errorResponse("File not found", 404, corsHeaders);
    }

    if (file.owner_id !== user.id) {
      return errorResponse("Only the file owner can delete or restore this file", 403, corsHeaders, "FORBIDDEN");
    }

    if (action === "trash") {
      if (file.deleted_at) {
        return jsonResponse({ trashed: true }, 200, corsHeaders);
      }

      const now = new Date().toISOString();
      const { error: updErr } = await supabaseAdmin
        .from("files")
        .update({ deleted_at: now })
        .eq("id", file.id);

      if (updErr) {
        return errorResponse("Failed to move file to trash", 500, corsHeaders);
      }

      // Disable active public links when moving to trash
      await supabaseAdmin
        .from("share_links")
        .update({ is_active: false, revoked_at: now })
        .eq("file_id", file.id)
        .eq("is_active", true);

      await logActivity(supabaseAdmin, {
        fileId: file.id,
        actorId: user.id,
        action: "file_trashed",
        metadata: { file_name: file.name },
      });

      return jsonResponse({ trashed: true, deleted_at: now }, 200, corsHeaders);
    }

    if (action === "restore") {
      if (!file.deleted_at) {
        return jsonResponse({ restored: true }, 200, corsHeaders);
      }

      // Keep restored files private until the owner explicitly shares them again
      await supabaseAdmin.from("file_permissions").delete().eq("file_id", file.id);
      await supabaseAdmin
        .from("share_links")
        .update({ is_active: false, revoked_at: new Date().toISOString() })
        .eq("file_id", file.id)
        .eq("is_active", true);

      const { error: restErr } = await supabaseAdmin
        .from("files")
        .update({ deleted_at: null })
        .eq("id", file.id);

      if (restErr) {
        return errorResponse("Failed to restore file", 500, corsHeaders);
      }

      await logActivity(supabaseAdmin, {
        fileId: file.id,
        actorId: user.id,
        action: "file_restored",
        metadata: { file_name: file.name, privacy_reset: true },
      });

      return jsonResponse({ restored: true }, 200, corsHeaders);
    }

    if (action === "permanent_delete") {
      const { data: versions } = await supabaseAdmin
        .from("file_versions")
        .select("storage_path")
        .eq("file_id", file.id);

      const paths = (versions ?? []).map((v) => v.storage_path).filter(Boolean);
      if (paths.length > 0) {
        const { error: removeErr } = await supabaseAdmin.storage.from(BUCKET).remove(paths);
        if (removeErr) {
          return errorResponse("Failed to remove stored file objects", 500, corsHeaders);
        }
      }

      await logActivity(supabaseAdmin, {
        fileId: null,
        actorId: user.id,
        action: "file_deleted",
        metadata: { deleted_file_id: file.id, file_name: file.name, versions_removed: paths.length },
      });

      const { error: delErr } = await supabaseAdmin.from("files").delete().eq("id", file.id);
      if (delErr) {
        return errorResponse("Failed to delete file record", 500, corsHeaders);
      }

      return jsonResponse({ deleted: true }, 200, corsHeaders);
    }

    return errorResponse("Unknown delete action", 400, corsHeaders);
  } catch (err) {
    console.error("delete-file error:", err instanceof Error ? err.message : "unknown");
    return errorResponse("Internal server error", 500, corsHeaders);
  }
});
