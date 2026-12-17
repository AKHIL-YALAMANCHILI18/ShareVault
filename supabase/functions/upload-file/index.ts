import { handleCorsPreflight, getCorsHeaders } from "../_shared/cors.ts";
import {
  DEFAULT_MAX_FILE_SIZE_BYTES,
  errorResponse,
  isAllowedFileType,
  jsonResponse,
  sanitizeFilename,
} from "../_shared/security.ts";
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

    const formData = await req.formData();
    const uploaded = formData.get("file");
    const folderId = formData.get("folderId")?.toString().trim() || null;
    const existingFileId = formData.get("fileId")?.toString().trim() || null;

    if (!(uploaded instanceof File)) {
      return errorResponse("Missing file in form data", 400, corsHeaders);
    }

    const cleanName = sanitizeFilename(uploaded.name);
    const mimeType = uploaded.type || "application/octet-stream";

    if (uploaded.size <= 0) {
      return errorResponse("Cannot upload an empty file", 400, corsHeaders);
    }

    if (uploaded.size > DEFAULT_MAX_FILE_SIZE_BYTES) {
      return errorResponse(
        `File exceeds maximum size limit of ${Math.round(DEFAULT_MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB`,
        413,
        corsHeaders,
        "FILE_TOO_LARGE"
      );
    }

    if (!isAllowedFileType(mimeType, cleanName)) {
      return errorResponse(
        "Unsupported file type. Allowed: PDF, images, plain text, Markdown, CSV, JSON, and Office documents.",
        415,
        corsHeaders,
        "UNSUPPORTED_MEDIA_TYPE"
      );
    }

    // Ensure profile exists (handles users created before schema migration)
    const fallbackName =
      (user.user_metadata?.display_name as string | undefined) ||
      (user.user_metadata?.full_name as string | undefined) ||
      user.email?.split("@")[0] ||
      "User";

    await supabaseAdmin.from("profiles").upsert(
      {
        id: user.id,
        email: (user.email ?? "").toLowerCase(),
        display_name: fallbackName,
      },
      { onConflict: "id", ignoreDuplicates: true }
    );

    const fileBytes = new Uint8Array(await uploaded.arrayBuffer());

    // Case 1: Replace / update existing file (Owner or Editor)
    if (existingFileId) {
      const { data: existingFile, error: fileErr } = await supabaseAdmin
        .from("files")
        .select("id, owner_id, name, deleted_at")
        .eq("id", existingFileId)
        .maybeSingle();

      if (fileErr || !existingFile) {
        return errorResponse("File not found", 404, corsHeaders);
      }

      if (existingFile.deleted_at) {
        return errorResponse("Cannot update a file that is in trash", 400, corsHeaders);
      }

      let canEdit = existingFile.owner_id === user.id;
      if (!canEdit) {
        const { data: perm } = await supabaseAdmin
          .from("file_permissions")
          .select("role")
          .eq("file_id", existingFile.id)
          .eq("recipient_id", user.id)
          .maybeSingle();
        canEdit = perm?.role === "editor";
      }

      if (!canEdit) {
        return errorResponse("You do not have permission to edit this file", 403, corsHeaders, "FORBIDDEN");
      }

      // Check owner's storage quota
      const { data: ownerProfile } = await supabaseAdmin
        .from("profiles")
        .select("storage_quota_bytes")
        .eq("id", existingFile.owner_id)
        .single();

      const { data: ownerVersions } = await supabaseAdmin
        .from("file_versions")
        .select("size_bytes, files!file_versions_file_id_fkey!inner(owner_id)")
        .eq("files.owner_id", existingFile.owner_id);

      const usedBytes = (ownerVersions ?? []).reduce((sum, v) => sum + (v.size_bytes ?? 0), 0);
      const quotaBytes = ownerProfile?.storage_quota_bytes ?? 104857600;
      if (usedBytes + uploaded.size > quotaBytes) {
        return errorResponse("Owner storage quota exceeded", 413, corsHeaders, "QUOTA_EXCEEDED");
      }

      const { data: latestVersion } = await supabaseAdmin
        .from("file_versions")
        .select("version_number")
        .eq("file_id", existingFile.id)
        .order("version_number", { ascending: false })
        .limit(1)
        .maybeSingle();

      const nextVersionNumber = (latestVersion?.version_number ?? 0) + 1;
      const versionId = crypto.randomUUID();
      const storagePath = `${existingFile.owner_id}/${existingFile.id}/${versionId}`;

      const { error: uploadErr } = await supabaseAdmin.storage
        .from(BUCKET)
        .upload(storagePath, fileBytes, {
          contentType: mimeType,
          upsert: false,
        });

      if (uploadErr) {
        return errorResponse("Failed to store file bytes", 500, corsHeaders);
      }

      const { error: versionInsertErr } = await supabaseAdmin.from("file_versions").insert({
        id: versionId,
        file_id: existingFile.id,
        storage_path: storagePath,
        version_number: nextVersionNumber,
        size_bytes: uploaded.size,
        mime_type: mimeType,
        uploaded_by: user.id,
      });

      if (versionInsertErr) {
        await supabaseAdmin.storage.from(BUCKET).remove([storagePath]);
        return errorResponse("Failed to record file version", 500, corsHeaders);
      }

      const { data: updatedFile, error: updateErr } = await supabaseAdmin
        .from("files")
        .update({
          current_version_id: versionId,
          size_bytes: uploaded.size,
          mime_type: mimeType,
        })
        .eq("id", existingFile.id)
        .select("*")
        .single();

      if (updateErr) {
        return errorResponse("Failed to update file metadata", 500, corsHeaders);
      }

      await logActivity(supabaseAdmin, {
        fileId: existingFile.id,
        actorId: user.id,
        action: "file_updated",
        metadata: { version: nextVersionNumber, file_name: existingFile.name, size_bytes: uploaded.size },
      });

      return jsonResponse({ file: updatedFile, versionNumber: nextVersionNumber }, 200, corsHeaders);
    }

    // Case 2: New file upload
    if (folderId) {
      const { data: folder } = await supabaseAdmin
        .from("folders")
        .select("id, owner_id, deleted_at")
        .eq("id", folderId)
        .maybeSingle();

      if (!folder || folder.owner_id !== user.id || folder.deleted_at) {
        return errorResponse("Invalid target folder", 400, corsHeaders);
      }
    }

    // Check user's storage quota
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("storage_quota_bytes")
      .eq("id", user.id)
      .single();

    const { data: existingVersions } = await supabaseAdmin
      .from("file_versions")
      .select("size_bytes, files!file_versions_file_id_fkey!inner(owner_id)")
      .eq("files.owner_id", user.id);

    const usedBytes = (existingVersions ?? []).reduce((sum, v) => sum + (v.size_bytes ?? 0), 0);
    const quotaBytes = profile?.storage_quota_bytes ?? 104857600;
    if (usedBytes + uploaded.size > quotaBytes) {
      return errorResponse("Storage limit exceeded", 413, corsHeaders, "QUOTA_EXCEEDED");
    }

    const fileId = crypto.randomUUID();
    const versionId = crypto.randomUUID();
    const storagePath = `${user.id}/${fileId}/${versionId}`;

    const { error: uploadErr } = await supabaseAdmin.storage
      .from(BUCKET)
      .upload(storagePath, fileBytes, {
        contentType: mimeType,
        upsert: false,
      });

    if (uploadErr) {
      return errorResponse("Failed to upload file to storage", 500, corsHeaders);
    }

    const { error: fileInsertErr } = await supabaseAdmin.from("files").insert({
      id: fileId,
      owner_id: user.id,
      folder_id: folderId,
      name: cleanName,
      mime_type: mimeType,
      size_bytes: uploaded.size,
    });

    if (fileInsertErr) {
      await supabaseAdmin.storage.from(BUCKET).remove([storagePath]);
      return errorResponse("Failed to create file record", 500, corsHeaders);
    }

    const { error: versionInsertErr } = await supabaseAdmin.from("file_versions").insert({
      id: versionId,
      file_id: fileId,
      storage_path: storagePath,
      version_number: 1,
      size_bytes: uploaded.size,
      mime_type: mimeType,
      uploaded_by: user.id,
    });

    if (versionInsertErr) {
      await supabaseAdmin.from("files").delete().eq("id", fileId);
      await supabaseAdmin.storage.from(BUCKET).remove([storagePath]);
      return errorResponse("Failed to create file version", 500, corsHeaders);
    }

    const { data: createdFile, error: linkErr } = await supabaseAdmin
      .from("files")
      .update({ current_version_id: versionId })
      .eq("id", fileId)
      .select("*")
      .single();

    if (linkErr) {
      return errorResponse("Failed to finalize file upload", 500, corsHeaders);
    }

    await logActivity(supabaseAdmin, {
      fileId,
      actorId: user.id,
      action: "file_uploaded",
      metadata: { file_name: cleanName, size_bytes: uploaded.size, mime_type: mimeType },
    });

    return jsonResponse({ file: createdFile, versionNumber: 1 }, 201, corsHeaders);
  } catch (err) {
    console.error("upload-file error:", err instanceof Error ? err.message : "unknown");
    return errorResponse("Internal server error", 500, corsHeaders);
  }
});
