import { getEdgeFunctionUrl, supabase } from "@/lib/supabase";
import type { FileRecord, FileWithMeta, FolderRecord } from "@/types/database";

async function getAccessToken(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) {
    throw new Error("Your session has expired. Please sign in again.");
  }
  return token;
}

export async function fetchMyFiles(
  userId: string,
  folderId: string | null
): Promise<{ folders: FolderRecord[]; files: FileWithMeta[] }> {
  let folderQuery = supabase
    .from("folders")
    .select("*")
    .eq("owner_id", userId)
    .is("deleted_at", null)
    .order("name", { ascending: true });

  folderQuery = folderId ? folderQuery.eq("parent_id", folderId) : folderQuery.is("parent_id", null);

  let fileQuery = supabase
    .from("files")
    .select("*")
    .eq("owner_id", userId)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  fileQuery = folderId ? fileQuery.eq("folder_id", folderId) : fileQuery.is("folder_id", null);

  const [foldersRes, filesRes, starredRes, permsRes, linksRes] = await Promise.all([
    folderQuery,
    fileQuery,
    supabase.from("starred_files").select("file_id").eq("user_id", userId),
    supabase.from("file_permissions").select("file_id").eq("granted_by", userId),
    supabase
      .from("share_links")
      .select("file_id, is_active, expires_at, revoked_at")
      .eq("created_by", userId)
      .eq("is_active", true)
      .is("revoked_at", null),
  ]);

  if (foldersRes.error) throw foldersRes.error;
  if (filesRes.error) throw filesRes.error;

  const starredSet = new Set((starredRes.data ?? []).map((s) => s.file_id));
  const permCounts = new Map<string, number>();
  for (const p of permsRes.data ?? []) {
    permCounts.set(p.file_id, (permCounts.get(p.file_id) ?? 0) + 1);
  }
  const activeLinkSet = new Set(
    (linksRes.data ?? [])
      .filter((l) => !l.expires_at || new Date(l.expires_at).getTime() > Date.now())
      .map((l) => l.file_id)
  );

  const files: FileWithMeta[] = ((filesRes.data ?? []) as FileRecord[]).map((f) => ({
    ...f,
    role: "owner",
    is_starred: starredSet.has(f.id),
    permission_count: permCounts.get(f.id) ?? 0,
    has_active_link: activeLinkSet.has(f.id),
    owner_name: "You",
  }));

  return {
    folders: (foldersRes.data ?? []) as FolderRecord[],
    files,
  };
}

export async function fetchFolderBreadcrumbs(folderId: string | null): Promise<FolderRecord[]> {
  if (!folderId) return [];
  const trail: FolderRecord[] = [];
  let cursor: string | null = folderId;
  let guard = 0;

  while (cursor && guard < 20) {
    guard += 1;
    const { data, error } = await supabase
      .from("folders")
      .select("*")
      .eq("id", cursor)
      .maybeSingle();

    if (error || !data) break;
    const folder = data as FolderRecord;
    trail.unshift(folder);
    cursor = folder.parent_id;
  }

  return trail;
}

export async function fetchAllMyFolders(userId: string): Promise<FolderRecord[]> {
  const { data, error } = await supabase
    .from("folders")
    .select("*")
    .eq("owner_id", userId)
    .is("deleted_at", null)
    .order("name", { ascending: true });
  if (error) throw error;
  return (data ?? []) as FolderRecord[];
}

export async function createFolder(
  userId: string,
  name: string,
  parentId: string | null
): Promise<FolderRecord> {
  const { data, error } = await supabase
    .from("folders")
    .insert({ owner_id: userId, name: name.trim(), parent_id: parentId })
    .select("*")
    .single();
  if (error) throw error;
  return data as FolderRecord;
}

export async function renameFolder(folderId: string, name: string): Promise<void> {
  const { error } = await supabase.from("folders").update({ name: name.trim() }).eq("id", folderId);
  if (error) throw error;
}

export async function deleteFolder(folderId: string): Promise<void> {
  const { error } = await supabase
    .from("folders")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", folderId);
  if (error) throw error;
}

export async function uploadFile(
  file: File,
  options?: { folderId?: string | null; fileId?: string }
): Promise<{ file: FileRecord; versionNumber: number }> {
  const token = await getAccessToken();
  const formData = new FormData();
  formData.append("file", file);
  if (options?.folderId) formData.append("folderId", options.folderId);
  if (options?.fileId) formData.append("fileId", options.fileId);

  const response = await fetch(getEdgeFunctionUrl("upload-file"), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || "Failed to upload file");
  }
  return payload;
}

export async function renameFile(fileId: string, name: string): Promise<void> {
  const { error } = await supabase.from("files").update({ name: name.trim() }).eq("id", fileId);
  if (error) throw error;
}

export async function moveFile(fileId: string, folderId: string | null): Promise<void> {
  const { error } = await supabase.from("files").update({ folder_id: folderId }).eq("id", fileId);
  if (error) throw error;
}

async function callDeleteEdgeFunction(
  action: "trash" | "restore" | "permanent_delete",
  fileId: string
): Promise<void> {
  const token = await getAccessToken();
  const response = await fetch(getEdgeFunctionUrl("delete-file"), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ action, fileId }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Failed to ${action} file`);
  }
}

export const trashFile = (fileId: string) => callDeleteEdgeFunction("trash", fileId);
export const restoreFile = (fileId: string) => callDeleteEdgeFunction("restore", fileId);
export const permanentDeleteFile = (fileId: string) => callDeleteEdgeFunction("permanent_delete", fileId);

export async function fetchFileContentBlob(
  fileId: string,
  mode: "preview" | "download"
): Promise<{ blob: Blob; contentType: string }> {
  const token = await getAccessToken();
  const url = `${getEdgeFunctionUrl("file-content")}?fileId=${encodeURIComponent(fileId)}&mode=${mode}`;

  const response = await fetch(url, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const errBody = await response.json().catch(() => ({}));
    throw new Error(errBody.error || "Unable to retrieve file content");
  }

  const blob = await response.blob();
  const contentType = response.headers.get("content-type") ?? "application/octet-stream";
  return { blob, contentType };
}

export async function downloadFile(fileId: string, filename: string): Promise<void> {
  const { blob } = await fetchFileContentBlob(fileId, "download");
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  }
}

export async function toggleStar(userId: string, fileId: string, currentlyStarred: boolean): Promise<void> {
  if (currentlyStarred) {
    const { error } = await supabase
      .from("starred_files")
      .delete()
      .eq("user_id", userId)
      .eq("file_id", fileId);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("starred_files")
      .insert({ user_id: userId, file_id: fileId });
    if (error) throw error;
  }
}

export async function fetchSharedWithMe(userId: string): Promise<FileWithMeta[]> {
  const { data: perms, error } = await supabase
    .from("file_permissions")
    .select("role, created_at, file:files(*)")
    .eq("recipient_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw error;

  const activeRows = (perms ?? []).filter(
    (p) => p.file && !(p.file as unknown as FileRecord).deleted_at
  );

  const { data: starredRes } = await supabase
    .from("starred_files")
    .select("file_id")
    .eq("user_id", userId);
  const starredSet = new Set((starredRes ?? []).map((s) => s.file_id));

  const enriched = await Promise.all(
    activeRows.map(async (row) => {
      const f = row.file as unknown as FileRecord;
      const { data: ownerRows } = await supabase.rpc("get_file_owner_summary", {
        p_owner_id: f.owner_id,
        p_file_id: f.id,
      });
      const ownerInfo = Array.isArray(ownerRows) ? ownerRows[0] : ownerRows;
      return {
        ...f,
        role: row.role as "viewer" | "editor",
        shared_at: row.created_at,
        is_starred: starredSet.has(f.id),
        owner_name: ownerInfo?.display_name ?? "Owner",
        owner_avatar: ownerInfo?.avatar_url ?? null,
      } satisfies FileWithMeta;
    })
  );

  return enriched;
}

export interface SharedByMeItem {
  file: FileRecord;
  permissions: Array<{
    id: string;
    recipient_id: string;
    role: "viewer" | "editor";
    updated_at: string;
    display_name?: string;
    email?: string;
  }>;
  activeLink: {
    id: string;
    expires_at: string | null;
    created_at: string;
  } | null;
}

export async function fetchSharedByMe(userId: string): Promise<SharedByMeItem[]> {
  const { data: files, error } = await supabase
    .from("files")
    .select("*")
    .eq("owner_id", userId)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false });

  if (error) throw error;
  const ownedFiles = (files ?? []) as FileRecord[];
  if (ownedFiles.length === 0) return [];

  const fileIds = ownedFiles.map((f) => f.id);
  const [permsRes, linksRes] = await Promise.all([
    supabase.from("file_permissions").select("*").in("file_id", fileIds),
    supabase
      .from("share_links")
      .select("id, file_id, is_active, expires_at, revoked_at, created_at")
      .in("file_id", fileIds)
      .eq("is_active", true)
      .is("revoked_at", null),
  ]);

  const permsByFile = new Map<string, SharedByMeItem["permissions"]>();
  for (const p of permsRes.data ?? []) {
    const arr = permsByFile.get(p.file_id) ?? [];
    arr.push({
      id: p.id,
      recipient_id: p.recipient_id,
      role: p.role,
      updated_at: p.updated_at,
    });
    permsByFile.set(p.file_id, arr);
  }

  const linkByFile = new Map<string, SharedByMeItem["activeLink"]>();
  for (const l of linksRes.data ?? []) {
    if (!l.expires_at || new Date(l.expires_at).getTime() > Date.now()) {
      linkByFile.set(l.file_id, {
        id: l.id,
        expires_at: l.expires_at,
        created_at: l.created_at,
      });
    }
  }

  return ownedFiles
    .filter((f) => (permsByFile.get(f.id)?.length ?? 0) > 0 || linkByFile.has(f.id))
    .map((f) => ({
      file: f,
      permissions: permsByFile.get(f.id) ?? [],
      activeLink: linkByFile.get(f.id) ?? null,
    }));
}

export async function fetchRecentFiles(userId: string): Promise<FileWithMeta[]> {
  const { data, error } = await supabase
    .from("recent_files")
    .select("last_accessed_at, file:files(*)")
    .eq("user_id", userId)
    .order("last_accessed_at", { ascending: false })
    .limit(30);

  if (error) throw error;

  return (data ?? [])
    .filter((r) => r.file && !(r.file as unknown as FileRecord).deleted_at)
    .map((r) => {
      const f = r.file as unknown as FileRecord;
      return {
        ...f,
        role: f.owner_id === userId ? "owner" : "viewer",
        owner_name: f.owner_id === userId ? "You" : "Shared",
      };
    });
}

export async function fetchStarredFiles(userId: string): Promise<FileWithMeta[]> {
  const { data, error } = await supabase
    .from("starred_files")
    .select("created_at, file:files(*)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  if (error) throw error;

  return (data ?? [])
    .filter((r) => r.file && !(r.file as unknown as FileRecord).deleted_at)
    .map((r) => {
      const f = r.file as unknown as FileRecord;
      return {
        ...f,
        role: f.owner_id === userId ? "owner" : "viewer",
        is_starred: true,
        owner_name: f.owner_id === userId ? "You" : "Shared",
      };
    });
}

export async function fetchTrashFiles(userId: string): Promise<FileWithMeta[]> {
  const { data, error } = await supabase
    .from("files")
    .select("*")
    .eq("owner_id", userId)
    .not("deleted_at", "is", null)
    .order("deleted_at", { ascending: false });

  if (error) throw error;
  return ((data ?? []) as FileRecord[]).map((f) => ({
    ...f,
    role: "owner",
    owner_name: "You",
  }));
}

export async function fetchFileById(userId: string, fileId: string): Promise<FileWithMeta | null> {
  const { data: file, error } = await supabase
    .from("files")
    .select("*")
    .eq("id", fileId)
    .maybeSingle();

  if (error || !file) return null;
  const f = file as FileRecord;

  if (f.owner_id === userId) {
    return { ...f, role: "owner", owner_name: "You" };
  }

  const { data: perm } = await supabase
    .from("file_permissions")
    .select("role")
    .eq("file_id", f.id)
    .eq("recipient_id", userId)
    .maybeSingle();

  if (!perm) return null;

  return {
    ...f,
    role: perm.role as "viewer" | "editor",
    owner_name: "Shared",
  };
}

export async function searchAccessibleFiles(userId: string, query: string): Promise<FileWithMeta[]> {
  const clean = query.trim();
  if (!clean) return [];

  const { data, error } = await supabase
    .from("files")
    .select("*")
    .is("deleted_at", null)
    .ilike("name", `%${clean}%`)
    .order("updated_at", { ascending: false })
    .limit(40);

  if (error) throw error;
  return ((data ?? []) as FileRecord[]).map((f) => ({
    ...f,
    role: f.owner_id === userId ? "owner" : "viewer",
    owner_name: f.owner_id === userId ? "You" : "Shared",
  }));
}

export async function fetchStorageUsed(userId: string): Promise<number> {
  const { data, error } = await supabase.rpc("get_user_storage_used", {
    p_user_id: userId,
  });
  if (error) return 0;
  return Number(data ?? 0);
}
