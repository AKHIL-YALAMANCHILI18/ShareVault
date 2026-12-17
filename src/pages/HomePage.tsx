import React, { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Clock, FolderOpen, Share2, Upload } from "lucide-react";
import { toast } from "sonner";
import { FileIcon } from "@/components/common/FileIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { DEFAULT_STORAGE_QUOTA_BYTES, MAX_FILE_SIZE_BYTES } from "@/lib/constants";
import { formatBytes, formatRelativeDate } from "@/lib/utils";
import { fetchActivityLogs } from "@/services/activityService";
import {
  fetchRecentFiles,
  fetchSharedWithMe,
  fetchStorageUsed,
  uploadFile,
} from "@/services/filesService";

const ACTION_LABELS: Record<string, string> = {
  file_uploaded: "Uploaded",
  file_renamed: "Renamed",
  file_updated: "Updated",
  file_shared: "Shared",
  permission_changed: "Changed permission on",
  access_revoked: "Revoked access on",
  public_link_created: "Created public link for",
  public_link_disabled: "Disabled public link for",
  file_downloaded: "Downloaded",
  file_restored: "Restored",
  file_deleted: "Permanently deleted",
  file_trashed: "Moved to trash",
};

export function HomePage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const { data: recentFiles = [], isLoading: loadingRecent } = useQuery({
    queryKey: ["recent-files", user?.id],
    queryFn: () => fetchRecentFiles(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: sharedWithMe = [], isLoading: loadingShared } = useQuery({
    queryKey: ["shared-with-me", user?.id],
    queryFn: () => fetchSharedWithMe(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: activity = [], isLoading: loadingActivity } = useQuery({
    queryKey: ["activity-logs"],
    queryFn: () => fetchActivityLogs(6),
    enabled: Boolean(user?.id),
  });

  const { data: storageUsed = 0 } = useQuery({
    queryKey: ["storage-used", user?.id],
    queryFn: () => fetchStorageUsed(user!.id),
    enabled: Boolean(user?.id),
  });

  const quota = profile?.storage_quota_bytes ?? DEFAULT_STORAGE_QUOTA_BYTES;
  const pct = Math.min(100, Math.round((storageUsed / quota) * 100));

  const handleQuickUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (selected.length === 0) return;
    setUploading(true);
    let count = 0;
    for (const f of selected) {
      if (f.size > MAX_FILE_SIZE_BYTES) {
        toast.error(`"${f.name}" exceeds 10 MB limit.`);
        continue;
      }
      try {
        await uploadFile(f);
        count += 1;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : `Failed to upload ${f.name}`);
      }
    }
    setUploading(false);
    if (count > 0) {
      toast.success(`Uploaded ${count} file${count > 1 ? "s" : ""}`);
      await queryClient.invalidateQueries({ queryKey: ["my-files"] });
      await queryClient.invalidateQueries({ queryKey: ["storage-used"] });
      await queryClient.invalidateQueries({ queryKey: ["activity-logs"] });
    }
  };

  const firstName = profile?.display_name?.split(" ")[0] || "there";

  return (
    <div className="space-y-6">
      {/* Greeting & Quick Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-[14px] border border-[#E2E8F0] bg-white p-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#1E293B]">
            Welcome back, {firstName}
          </h1>
          <p className="mt-1 text-sm text-[#64748B]">
            Your files. Your access. Your control.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={handleQuickUpload}
          />
          <Button onClick={() => fileInputRef.current?.click()} disabled={uploading}>
            <Upload className="h-4 w-4" />
            {uploading ? "Uploading..." : "Quick upload"}
          </Button>
          <Button variant="outline" asChild>
            <Link to="/files">
              <FolderOpen className="h-4 w-4" />
              My Files
            </Link>
          </Button>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recently Accessed */}
        <section className="lg:col-span-2 rounded-[14px] border border-[#E2E8F0] bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#6366F1]" />
              <h2 className="text-sm font-semibold text-[#1E293B]">Recently accessed</h2>
            </div>
            <Link to="/recent" className="inline-flex items-center gap-1 text-xs font-medium text-[#6366F1] hover:text-[#4F46E5]">
              View all <ArrowRight className="h-3 w-3" />
            </Link>
          </div>

          {loadingRecent ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : recentFiles.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#64748B]">
              Files you preview or download will appear here.
            </p>
          ) : (
            <div className="divide-y divide-[#F1F5F9]">
              {recentFiles.slice(0, 5).map((file) => (
                <button
                  key={file.id}
                  type="button"
                  onClick={() => navigate(`/files/${file.id}/preview`)}
                  className="flex w-full items-center justify-between gap-3 py-2.5 text-left hover:bg-[#F8FAFC] rounded-[8px] px-2 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileIcon mimeType={file.mime_type} filename={file.name} />
                    <span className="truncate text-sm font-medium text-[#1E293B]">{file.name}</span>
                  </div>
                  <span className="shrink-0 text-xs text-[#64748B]">
                    {formatBytes(file.size_bytes)} · {formatRelativeDate(file.updated_at)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Storage & Shared Summary */}
        <div className="space-y-6">
          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-5">
            <h2 className="text-sm font-semibold text-[#1E293B]">Storage usage</h2>
            <p className="mt-2 text-2xl font-semibold text-[#1E293B]">{formatBytes(storageUsed)}</p>
            <p className="text-xs text-[#64748B]">of {formatBytes(quota)} allocated ({pct}%)</p>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
              <div
                className="h-full rounded-full bg-[#6366F1] transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
          </section>

          <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-5">
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Share2 className="h-4 w-4 text-[#6366F1]" />
                <h2 className="text-sm font-semibold text-[#1E293B]">Shared with you</h2>
              </div>
              <Link to="/shared-with-me" className="text-xs font-medium text-[#6366F1] hover:text-[#4F46E5]">
                Open
              </Link>
            </div>
            {loadingShared ? (
              <Skeleton className="h-12 w-full" />
            ) : sharedWithMe.length === 0 ? (
              <p className="text-xs text-[#64748B]">No files shared with you yet.</p>
            ) : (
              <div className="space-y-2">
                {sharedWithMe.slice(0, 3).map((file) => (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => navigate(`/files/${file.id}/preview`)}
                    className="flex w-full items-center justify-between gap-2 rounded-[8px] px-2 py-1.5 text-left hover:bg-[#F8FAFC]"
                  >
                    <span className="truncate text-xs font-medium text-[#1E293B]">{file.name}</span>
                    <Badge variant="neutral" className="capitalize shrink-0">
                      {file.role}
                    </Badge>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Recent Activity */}
      <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#1E293B]">Recent activity</h2>
          <Link to="/activity" className="inline-flex items-center gap-1 text-xs font-medium text-[#6366F1] hover:text-[#4F46E5]">
            Full log <ArrowRight className="h-3 w-3" />
          </Link>
        </div>
        {loadingActivity ? (
          <Skeleton className="h-20 w-full" />
        ) : activity.length === 0 ? (
          <p className="py-4 text-center text-sm text-[#64748B]">No recorded activity yet.</p>
        ) : (
          <div className="divide-y divide-[#F1F5F9]">
            {activity.map((item) => {
              const fileName = (item.metadata?.file_name as string | undefined) ?? "a file";
              return (
                <div key={item.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                  <p className="text-[#1E293B]">
                    <span className="font-medium">{ACTION_LABELS[item.action] ?? item.action}</span>{" "}
                    <span className="text-[#475569]">&ldquo;{fileName}&rdquo;</span>
                  </p>
                  <span className="shrink-0 text-xs text-[#64748B]">
                    {formatRelativeDate(item.created_at)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
