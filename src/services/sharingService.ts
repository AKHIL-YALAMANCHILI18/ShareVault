import { getEdgeFunctionUrl, supabase } from "@/lib/supabase";
import type { ShareLinkRecord, ShareRecipientInfo, ShareRole } from "@/types/database";

async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error("Your session has expired. Please sign in again.");
  }
  return token;
}

export interface SharingStateResponse {
  file: { id: string; name: string };
  owner: {
    id: string;
    display_name: string;
    email: string;
    avatar_url: string | null;
  };
  permissions: ShareRecipientInfo[];
  activeLink: ShareLinkRecord | null;
}

export async function getSharingState(fileId: string): Promise<SharingStateResponse> {
  const token = await getAccessToken();
  const url = `${getEdgeFunctionUrl("manage-sharing")}?fileId=${encodeURIComponent(fileId)}`;
  const res = await fetch(url, {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.error || "Failed to load sharing settings");
  }
  return payload;
}

async function postSharingAction<T>(body: Record<string, unknown>): Promise<T> {
  const token = await getAccessToken();
  const res = await fetch(getEdgeFunctionUrl("manage-sharing"), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payload.error || "Sharing operation failed");
  }
  return payload as T;
}

export const grantAccess = (fileId: string, email: string, role: ShareRole) =>
  postSharingAction<{ permission: ShareRecipientInfo }>({
    action: "grant",
    fileId,
    email,
    role,
  });

export const updateRecipientRole = (fileId: string, recipientId: string, role: ShareRole) =>
  postSharingAction<{ permission: { id: string; role: ShareRole } }>({
    action: "update_role",
    fileId,
    recipientId,
    role,
  });

export const revokeAccess = (fileId: string, recipientId: string) =>
  postSharingAction<{ revoked: boolean }>({
    action: "revoke",
    fileId,
    recipientId,
  });

export const revokeAllAccess = (fileId: string) =>
  postSharingAction<{ revokedAll: boolean }>({
    action: "revoke_all",
    fileId,
  });

export const createPublicLink = (fileId: string, expiresAt: string | null) =>
  postSharingAction<{ link: ShareLinkRecord; rawToken: string }>({
    action: "create_link",
    fileId,
    expiresAt,
  });

export const disablePublicLink = (fileId: string) =>
  postSharingAction<{ disabled: boolean }>({
    action: "disable_link",
    fileId,
  });

export interface PublicFileMeta {
  file: {
    id: string;
    name: string;
    mime_type: string;
    size_bytes: number;
  };
  expires_at: string | null;
}

export class PublicShareError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

export async function fetchPublicFileMeta(rawToken: string): Promise<PublicFileMeta> {
  const url = `${getEdgeFunctionUrl("public-share")}?action=meta`;
  const res = await fetch(url, {
    method: "GET",
    headers: {
      "x-share-token": rawToken,
    },
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new PublicShareError(
      payload.error || "Unable to load shared file",
      payload.code || "INVALID_LINK"
    );
  }
  return payload as PublicFileMeta;
}

export async function fetchPublicFileBlob(
  rawToken: string,
  action: "preview" | "download"
): Promise<{ blob: Blob; contentType: string }> {
  const url = `${getEdgeFunctionUrl("public-share")}?action=${action}`;
  const res = await fetch(url, {
    method: "GET",
    headers: {
      "x-share-token": rawToken,
    },
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new PublicShareError(
      payload.error || "Unable to retrieve file",
      payload.code || "FILE_UNAVAILABLE"
    );
  }
  const blob = await res.blob();
  return {
    blob,
    contentType: res.headers.get("content-type") ?? "application/octet-stream",
  };
}
