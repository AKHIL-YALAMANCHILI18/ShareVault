export type FileRole = "owner" | "editor" | "viewer";
export type ShareRole = "viewer" | "editor";
export type FileViewMode = "list" | "grid";

export interface Profile {
  id: string;
  email: string;
  display_name: string;
  avatar_url: string | null;
  default_view: FileViewMode;
  notify_on_share: boolean;
  notify_on_permission_change: boolean;
  storage_quota_bytes: number;
  created_at: string;
  updated_at: string;
}

export interface FolderRecord {
  id: string;
  owner_id: string;
  parent_id: string | null;
  name: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface FileRecord {
  id: string;
  owner_id: string;
  folder_id: string | null;
  name: string;
  mime_type: string;
  size_bytes: number;
  current_version_id: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface FilePermissionRecord {
  id: string;
  file_id: string;
  recipient_id: string;
  granted_by: string;
  role: ShareRole;
  created_at: string;
  updated_at: string;
}

export interface ShareRecipientInfo {
  id: string;
  file_id: string;
  recipient_id: string;
  role: ShareRole;
  created_at: string;
  updated_at: string;
  recipient: {
    id: string;
    display_name: string;
    email: string;
    avatar_url: string | null;
  };
}

export interface ShareLinkRecord {
  id: string;
  file_id: string;
  is_active: boolean;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export interface FileWithMeta extends FileRecord {
  role: FileRole;
  is_starred?: boolean;
  owner_name?: string;
  owner_avatar?: string | null;
  shared_at?: string;
  permission_count?: number;
  has_active_link?: boolean;
}

export interface ActivityLogRecord {
  id: string;
  file_id: string | null;
  actor_id: string | null;
  action:
    | "file_uploaded"
    | "file_renamed"
    | "file_updated"
    | "file_shared"
    | "permission_changed"
    | "access_revoked"
    | "public_link_created"
    | "public_link_disabled"
    | "file_downloaded"
    | "file_restored"
    | "file_deleted"
    | "file_trashed";
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface NotificationRecord {
  id: string;
  user_id: string;
  type: "file_shared" | "permission_changed" | "access_revoked";
  message: string;
  is_read: boolean;
  created_at: string;
}
