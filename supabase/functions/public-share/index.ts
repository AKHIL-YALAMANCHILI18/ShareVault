import { handleCorsPreflight, getCorsHeaders } from "../_shared/cors.ts";
import {
  checkRateLimit,
  errorResponse,
  jsonResponse,
  sanitizeFilename,
  sha256Hex,
} from "../_shared/security.ts";
import { getSupabaseAdmin, logActivity } from "../_shared/supabase.ts";

const BUCKET = "sharevault-files";

function getSafeContentType(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (
    lower.includes("html") ||
    lower.includes("svg") ||
    lower.includes("javascript") ||
    lower.includes("ecmascript")
  ) {
    return "text/plain; charset=utf-8";
  }
  return lower || "application/octet-stream";
}

function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return req.headers.get("cf-connecting-ip") ?? "unknown";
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
    const clientIp = getClientIp(req);
    const rate = await checkRateLimit(supabaseAdmin, `public-share:${clientIp}`, 30, 60);
    if (!rate.allowed) {
      return errorResponse(
        `Too many requests. Please try again in ${rate.retryAfterSeconds ?? 60} seconds.`,
        429,
        corsHeaders,
        "RATE_LIMITED"
      );
    }

    const rawToken = req.headers.get("x-share-token")?.trim();
    if (!rawToken || rawToken.length < 16) {
      return errorResponse("Invalid sharing link", 404, corsHeaders, "INVALID_LINK");
    }

    const url = new URL(req.url);
    const action = url.searchParams.get("action") ?? "meta";
    const tokenHash = await sha256Hex(rawToken);

    const { data: link } = await supabaseAdmin
      .from("share_links")
      .select("id, file_id, is_active, expires_at, revoked_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();

    if (!link) {
      return errorResponse("This sharing link is invalid or does not exist.", 404, corsHeaders, "INVALID_LINK");
    }

    if (!link.is_active || link.revoked_at) {
      return errorResponse("This sharing link has been revoked by the owner.", 410, corsHeaders, "REVOKED_LINK");
    }

    if (link.expires_at && new Date(link.expires_at).getTime() <= Date.now()) {
      return errorResponse("This sharing link has expired.", 410, corsHeaders, "EXPIRED_LINK");
    }

    const { data: file } = await supabaseAdmin
      .from("files")
      .select("id, name, mime_type, size_bytes, current_version_id, deleted_at")
      .eq("id", link.file_id)
      .maybeSingle();

    if (!file || file.deleted_at || !file.current_version_id) {
      return errorResponse("This file is no longer available.", 410, corsHeaders, "FILE_UNAVAILABLE");
    }

    if (action === "meta") {
      return jsonResponse(
        {
          file: {
            id: file.id,
            name: file.name,
            mime_type: file.mime_type,
            size_bytes: file.size_bytes,
          },
          expires_at: link.expires_at,
        },
        200,
        corsHeaders
      );
    }

    const { data: version } = await supabaseAdmin
      .from("file_versions")
      .select("storage_path, mime_type")
      .eq("id", file.current_version_id)
      .maybeSingle();

    if (!version) {
      return errorResponse("This file is no longer available.", 410, corsHeaders, "FILE_UNAVAILABLE");
    }

    const { data: blob, error: dlErr } = await supabaseAdmin.storage
      .from(BUCKET)
      .download(version.storage_path);

    if (dlErr || !blob) {
      return errorResponse("Unable to retrieve file content.", 500, corsHeaders);
    }

    if (action === "download") {
      await logActivity(supabaseAdmin, {
        fileId: file.id,
        actorId: null,
        action: "file_downloaded",
        metadata: { file_name: file.name, via: "public_link", link_id: link.id },
      });
    }

    const safeName = sanitizeFilename(file.name).replace(/"/g, "'");
    const safeContentType = getSafeContentType(version.mime_type || file.mime_type);
    const disposition =
      action === "download" ? `attachment; filename="${safeName}"` : `inline; filename="${safeName}"`;

    return new Response(blob, {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": safeContentType,
        "Content-Disposition": disposition,
        "Content-Security-Policy": "default-src 'none'; sandbox",
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "Pragma": "no-cache",
      },
    });
  } catch (err) {
    console.error("public-share error:", err instanceof Error ? err.message : "unknown");
    return errorResponse("Unable to process sharing link", 500, corsHeaders);
  }
});
