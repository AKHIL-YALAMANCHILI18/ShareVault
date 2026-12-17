import { handleCorsPreflight, getCorsHeaders } from "../_shared/cors.ts";
import {
  errorResponse,
  generateSecureToken,
  jsonResponse,
  sha256Hex,
} from "../_shared/security.ts";
import {
  authenticateRequest,
  createNotification,
  getSupabaseAdmin,
  logActivity,
} from "../_shared/supabase.ts";

Deno.serve(async (req: Request) => {
  const preflight = handleCorsPreflight(req);
  if (preflight) return preflight;

  const corsHeaders = getCorsHeaders(req);

  try {
    const supabaseAdmin = getSupabaseAdmin();
    const { user, error: authError } = await authenticateRequest(req, supabaseAdmin);
    if (!user) {
      return errorResponse(authError ?? "Unauthorized", 401, corsHeaders);
    }

    if (req.method === "GET") {
      const url = new URL(req.url);
      const fileId = url.searchParams.get("fileId")?.trim();
      if (!fileId) {
        return errorResponse("Missing fileId", 400, corsHeaders);
      }

      const { data: file } = await supabaseAdmin
        .from("files")
        .select("id, owner_id, name, deleted_at")
        .eq("id", fileId)
        .maybeSingle();

      if (!file || file.deleted_at) {
        return errorResponse("File not found", 404, corsHeaders);
      }

      if (file.owner_id !== user.id) {
        return errorResponse("Only the file owner can manage sharing", 403, corsHeaders, "FORBIDDEN");
      }

      const { data: ownerProfile } = await supabaseAdmin
        .from("profiles")
        .select("id, display_name, email, avatar_url")
        .eq("id", file.owner_id)
        .single();

      const { data: permissions } = await supabaseAdmin
        .from("file_permissions")
        .select(
          "id, file_id, recipient_id, role, created_at, updated_at, recipient:profiles!file_permissions_recipient_id_fkey(id, display_name, email, avatar_url)"
        )
        .eq("file_id", file.id)
        .order("created_at", { ascending: true });

      const { data: activeLink } = await supabaseAdmin
        .from("share_links")
        .select("id, file_id, is_active, expires_at, revoked_at, created_at")
        .eq("file_id", file.id)
        .eq("is_active", true)
        .is("revoked_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      return jsonResponse(
        {
          file: { id: file.id, name: file.name },
          owner: ownerProfile,
          permissions: permissions ?? [],
          activeLink: activeLink ?? null,
        },
        200,
        corsHeaders
      );
    }

    if (req.method !== "POST") {
      return errorResponse("Method not allowed", 405, corsHeaders);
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

    if (!file || file.deleted_at) {
      return errorResponse("File not found", 404, corsHeaders);
    }

    if (file.owner_id !== user.id) {
      return errorResponse("Only the file owner can manage sharing", 403, corsHeaders, "FORBIDDEN");
    }

    if (action === "grant") {
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      const role = body.role === "editor" ? "editor" : body.role === "viewer" ? "viewer" : null;

      if (!email || !role) {
        return errorResponse("Valid recipient email and role (viewer or editor) are required", 400, corsHeaders);
      }

      const { data: recipient } = await supabaseAdmin
        .from("profiles")
        .select("id, display_name, email, avatar_url")
        .eq("email", email)
        .maybeSingle();

      if (!recipient) {
        return errorResponse("No registered ShareVault user found with that email", 404, corsHeaders, "RECIPIENT_NOT_FOUND");
      }

      if (recipient.id === user.id) {
        return errorResponse("You already own this file", 400, corsHeaders, "SELF_SHARE");
      }

      const { data: existing } = await supabaseAdmin
        .from("file_permissions")
        .select("id")
        .eq("file_id", file.id)
        .eq("recipient_id", recipient.id)
        .maybeSingle();

      if (existing) {
        return errorResponse("This user already has access to this file", 409, corsHeaders, "DUPLICATE_SHARE");
      }

      const { data: permission, error: insertErr } = await supabaseAdmin
        .from("file_permissions")
        .insert({
          file_id: file.id,
          recipient_id: recipient.id,
          granted_by: user.id,
          role,
        })
        .select("id, file_id, recipient_id, role, created_at, updated_at")
        .single();

      if (insertErr) {
        return errorResponse("Failed to grant access", 500, corsHeaders);
      }

      await logActivity(supabaseAdmin, {
        fileId: file.id,
        actorId: user.id,
        action: "file_shared",
        metadata: { file_name: file.name, recipient_email: recipient.email, role },
      });

      await createNotification(supabaseAdmin, {
        userId: recipient.id,
        type: "file_shared",
        message: `You were granted ${role} access to "${file.name}".`,
      });

      return jsonResponse({ permission: { ...permission, recipient } }, 201, corsHeaders);
    }

    if (action === "update_role") {
      const recipientId = typeof body.recipientId === "string" ? body.recipientId.trim() : "";
      const role = body.role === "editor" ? "editor" : body.role === "viewer" ? "viewer" : null;

      if (!recipientId || !role) {
        return errorResponse("Missing recipientId or valid role", 400, corsHeaders);
      }

      const { data: updated, error: updateErr } = await supabaseAdmin
        .from("file_permissions")
        .update({ role })
        .eq("file_id", file.id)
        .eq("recipient_id", recipientId)
        .select("id, file_id, recipient_id, role, updated_at")
        .maybeSingle();

      if (updateErr || !updated) {
        return errorResponse("Permission record not found", 404, corsHeaders);
      }

      await logActivity(supabaseAdmin, {
        fileId: file.id,
        actorId: user.id,
        action: "permission_changed",
        metadata: { file_name: file.name, recipient_id: recipientId, new_role: role },
      });

      await createNotification(supabaseAdmin, {
        userId: recipientId,
        type: "permission_changed",
        message: `Your access to "${file.name}" was changed to ${role}.`,
      });

      return jsonResponse({ permission: updated }, 200, corsHeaders);
    }

    if (action === "revoke") {
      const recipientId = typeof body.recipientId === "string" ? body.recipientId.trim() : "";
      if (!recipientId) {
        return errorResponse("Missing recipientId", 400, corsHeaders);
      }

      const { data: deleted, error: delErr } = await supabaseAdmin
        .from("file_permissions")
        .delete()
        .eq("file_id", file.id)
        .eq("recipient_id", recipientId)
        .select("id")
        .maybeSingle();

      if (delErr || !deleted) {
        return errorResponse("Permission record not found", 404, corsHeaders);
      }

      await logActivity(supabaseAdmin, {
        fileId: file.id,
        actorId: user.id,
        action: "access_revoked",
        metadata: { file_name: file.name, recipient_id: recipientId },
      });

      await createNotification(supabaseAdmin, {
        userId: recipientId,
        type: "access_revoked",
        message: `Your access to "${file.name}" has been revoked.`,
      });

      return jsonResponse({ revoked: true, recipientId }, 200, corsHeaders);
    }

    if (action === "revoke_all") {
      const { data: existingPerms } = await supabaseAdmin
        .from("file_permissions")
        .select("recipient_id")
        .eq("file_id", file.id);

      const { error: delErr } = await supabaseAdmin
        .from("file_permissions")
        .delete()
        .eq("file_id", file.id);

      if (delErr) {
        return errorResponse("Failed to revoke permissions", 500, corsHeaders);
      }

      for (const p of existingPerms ?? []) {
        await createNotification(supabaseAdmin, {
          userId: p.recipient_id,
          type: "access_revoked",
          message: `Your access to "${file.name}" has been revoked.`,
        });
      }

      await logActivity(supabaseAdmin, {
        fileId: file.id,
        actorId: user.id,
        action: "access_revoked",
        metadata: { file_name: file.name, scope: "all_recipients" },
      });

      return jsonResponse({ revokedAll: true }, 200, corsHeaders);
    }

    if (action === "create_link") {
      const expiresAtRaw = body.expiresAt ? String(body.expiresAt) : null;
      let expiresAt: string | null = null;
      if (expiresAtRaw) {
        const parsed = new Date(expiresAtRaw);
        if (Number.isNaN(parsed.getTime()) || parsed.getTime() <= Date.now()) {
          return errorResponse("Expiration date must be in the future", 400, corsHeaders);
        }
        expiresAt = parsed.toISOString();
      }

      // Deactivate any previous active links (rotation)
      await supabaseAdmin
        .from("share_links")
        .update({ is_active: false, revoked_at: new Date().toISOString() })
        .eq("file_id", file.id)
        .eq("is_active", true);

      const rawToken = generateSecureToken();
      const tokenHash = await sha256Hex(rawToken);

      const { data: link, error: linkErr } = await supabaseAdmin
        .from("share_links")
        .insert({
          file_id: file.id,
          token_hash: tokenHash,
          created_by: user.id,
          is_active: true,
          expires_at: expiresAt,
        })
        .select("id, file_id, is_active, expires_at, created_at")
        .single();

      if (linkErr) {
        return errorResponse("Failed to create public share link", 500, corsHeaders);
      }

      // Never log rawToken
      await logActivity(supabaseAdmin, {
        fileId: file.id,
        actorId: user.id,
        action: "public_link_created",
        metadata: { file_name: file.name, link_id: link.id, expires_at: expiresAt },
      });

      return jsonResponse({ link, rawToken }, 201, corsHeaders);
    }

    if (action === "disable_link") {
      const { error: disableErr } = await supabaseAdmin
        .from("share_links")
        .update({ is_active: false, revoked_at: new Date().toISOString() })
        .eq("file_id", file.id)
        .eq("is_active", true);

      if (disableErr) {
        return errorResponse("Failed to disable public link", 500, corsHeaders);
      }

      await logActivity(supabaseAdmin, {
        fileId: file.id,
        actorId: user.id,
        action: "public_link_disabled",
        metadata: { file_name: file.name },
      });

      return jsonResponse({ disabled: true }, 200, corsHeaders);
    }

    return errorResponse("Unknown sharing action", 400, corsHeaders);
  } catch (err) {
    console.error("manage-sharing error:", err instanceof Error ? err.message : "unknown");
    return errorResponse("Internal server error", 500, corsHeaders);
  }
});
