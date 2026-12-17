import { createClient, type SupabaseClient, type User } from "https://esm.sh/@supabase/supabase-js@2.49.1";

export function getSupabaseAdmin(): SupabaseClient {
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!url || !serviceKey) {
    throw new Error("Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  }

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
}

export async function authenticateRequest(
  req: Request,
  supabaseAdmin: SupabaseClient
): Promise<{ user: User | null; error?: string }> {
  const authHeader = req.headers.get("authorization");
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return { user: null, error: "Missing or invalid authorization header" };
  }

  const token = authHeader.slice("Bearer ".length).trim();
  if (!token) {
    return { user: null, error: "Empty bearer token" };
  }

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) {
    return { user: null, error: "Invalid or expired session" };
  }

  return { user: data.user };
}

export async function logActivity(
  supabaseAdmin: SupabaseClient,
  params: {
    fileId: string | null;
    actorId: string | null;
    action: string;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await supabaseAdmin.from("activity_logs").insert({
    file_id: params.fileId,
    actor_id: params.actorId,
    action: params.action,
    metadata: params.metadata ?? {},
  });
}

export async function createNotification(
  supabaseAdmin: SupabaseClient,
  params: {
    userId: string;
    type: "file_shared" | "permission_changed" | "access_revoked";
    message: string;
  }
): Promise<void> {
  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select("notify_on_share, notify_on_permission_change")
    .eq("id", params.userId)
    .maybeSingle();

  if (params.type === "file_shared" && profile && !profile.notify_on_share) {
    return;
  }
  if (
    (params.type === "permission_changed" || params.type === "access_revoked") &&
    profile &&
    !profile.notify_on_permission_change
  ) {
    return;
  }

  await supabaseAdmin.from("notifications").insert({
    user_id: params.userId,
    type: params.type,
    message: params.message,
  });
}
