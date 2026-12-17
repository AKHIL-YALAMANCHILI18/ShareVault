import { useQuery } from "@tanstack/react-query";
import { Activity } from "lucide-react";
import { EmptyState } from "@/components/common/EmptyState";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { formatDateTime } from "@/lib/utils";
import { fetchActivityLogs } from "@/services/activityService";

const ACTION_BADGES: Record<string, { label: string; variant: "neutral" | "accent" | "success" | "warning" | "danger" }> = {
  file_uploaded: { label: "Uploaded", variant: "accent" },
  file_renamed: { label: "Renamed", variant: "neutral" },
  file_updated: { label: "Updated", variant: "accent" },
  file_shared: { label: "Shared", variant: "success" },
  permission_changed: { label: "Role changed", variant: "warning" },
  access_revoked: { label: "Revoked", variant: "danger" },
  public_link_created: { label: "Public link created", variant: "accent" },
  public_link_disabled: { label: "Public link disabled", variant: "danger" },
  file_downloaded: { label: "Downloaded", variant: "neutral" },
  file_restored: { label: "Restored", variant: "success" },
  file_trashed: { label: "Trashed", variant: "warning" },
  file_deleted: { label: "Deleted", variant: "danger" },
};

export function ActivityPage() {
  const { user } = useAuth();
  const { data: logs = [], isLoading } = useQuery({
    queryKey: ["activity-logs", user?.id],
    queryFn: () => fetchActivityLogs(50),
    enabled: Boolean(user?.id),
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#1E293B]">Activity</h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Audit trail of uploads, sharing changes, revocations, and downloads on your files.
        </p>
      </div>

      {isLoading ? (
        <Skeleton className="h-48 w-full rounded-[14px]" />
      ) : logs.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="No activity recorded yet"
          description="Actions on your files and sharing links will appear here."
        />
      ) : (
        <div className="divide-y divide-[#F1F5F9] rounded-[14px] border border-[#E2E8F0] bg-white">
          {logs.map((log) => {
            const info = ACTION_BADGES[log.action] ?? { label: log.action, variant: "neutral" as const };
            const fileName = (log.metadata?.file_name as string | undefined) ?? "File";
            const via = log.metadata?.via as string | undefined;

            return (
              <div
                key={log.id}
                className="flex flex-col gap-1.5 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex flex-wrap items-center gap-2.5">
                  <Badge variant={info.variant}>{info.label}</Badge>
                  <span className="text-sm font-medium text-[#1E293B]">{fileName}</span>
                  {via === "public_link" && (
                    <span className="text-xs text-[#64748B]">via public link</span>
                  )}
                </div>
                <span className="text-xs text-[#64748B]">{formatDateTime(log.created_at)}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
