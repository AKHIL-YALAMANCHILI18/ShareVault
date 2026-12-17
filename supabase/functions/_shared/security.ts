import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

export const DEFAULT_MAX_FILE_SIZE_BYTES = Number(
  Deno.env.get("MAX_FILE_SIZE_BYTES") ?? "10485760"
);

export const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "text/plain",
  "text/markdown",
  "text/csv",
  "application/json",
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.ms-powerpoint",
]);

export function isAllowedFileType(mimeType: string, filename: string): boolean {
  if (ALLOWED_MIME_TYPES.has(mimeType)) {
    return true;
  }
  // Browsers sometimes send empty or application/octet-stream for .md or .txt
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  if ((mimeType === "" || mimeType === "application/octet-stream") && ["md", "txt", "csv", "json"].includes(ext)) {
    return true;
  }
  return false;
}

export function sanitizeFilename(rawName: string): string {
  const base = rawName
    .replace(/[/\\]/g, "_")
    .replace(/\.\./g, "_")
    .replace(/[\x00-\x1f\x7f]/g, "")
    .trim();
  if (!base) return "untitled";
  return base.slice(0, 255);
}

export async function sha256Hex(value: string): Promise<string> {
  const data = new TextEncoder().encode(value);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export function generateSecureToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

export async function checkRateLimit(
  supabaseAdmin: SupabaseClient,
  key: string,
  maxAttempts: number,
  windowSeconds: number
): Promise<{ allowed: boolean; retryAfterSeconds?: number }> {
  const now = new Date();
  const { data: existing } = await supabaseAdmin
    .from("rate_limit_buckets")
    .select("attempts, window_started_at")
    .eq("key", key)
    .maybeSingle();

  if (!existing) {
    await supabaseAdmin
      .from("rate_limit_buckets")
      .insert({ key, attempts: 1, window_started_at: now.toISOString() });
    return { allowed: true };
  }

  const windowStart = new Date(existing.window_started_at);
  const elapsedSeconds = (now.getTime() - windowStart.getTime()) / 1000;

  if (elapsedSeconds > windowSeconds) {
    await supabaseAdmin
      .from("rate_limit_buckets")
      .update({ attempts: 1, window_started_at: now.toISOString() })
      .eq("key", key);
    return { allowed: true };
  }

  if (existing.attempts >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(windowSeconds - elapsedSeconds)),
    };
  }

  await supabaseAdmin
    .from("rate_limit_buckets")
    .update({ attempts: existing.attempts + 1 })
    .eq("key", key);

  return { allowed: true };
}

export function jsonResponse(
  body: unknown,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

export function errorResponse(
  message: string,
  status: number,
  corsHeaders: Record<string, string>,
  code?: string
): Response {
  return jsonResponse({ error: message, code }, status, corsHeaders);
}
