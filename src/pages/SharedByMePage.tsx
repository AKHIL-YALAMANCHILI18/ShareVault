import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Globe, Link2Off, Settings2, Share2, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { EmptyState } from "@/components/common/EmptyState";
import { FileIcon } from "@/components/common/FileIcon";
import { ShareModal } from "@/components/sharing/ShareModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { formatRelativeDate } from "@/lib/utils";
import { fetchSharedByMe, type SharedByMeItem } from "@/services/filesService";
import { disablePublicLink, revokeAllAccess } from "@/services/sharingService";

export function SharedByMePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [managingFile, setManagingFile] = useState<{ id: string; name: string } | null>(null);
  const [revokeAllTarget, setRevokeAllTarget] = useState<SharedByMeItem | null>(null);
  const [disableLinkTarget, setDisableLinkTarget] = useState<SharedByMeItem | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: items = [], isLoading } = useQuery({
    queryKey: ["shared-by-me", user?.id],
    queryFn: () => fetchSharedByMe(user!.id),
    enabled: Boolean(user?.id),
    refetchOnMount: "always",
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["shared-by-me"] });
    await queryClient.invalidateQueries({ queryKey: ["my-files"] });
    await queryClient.invalidateQueries({ queryKey: ["activity-logs"] });
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#1E293B]">Shared by Me</h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Monitor and revoke active recipient permissions and public links on your files.
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-2 rounded-[14px] border border-[#E2E8F0] bg-white p-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={Share2}
          title="No active shares"
          description="Files you share with collaborators or via public links will appear here for quick access control."
        />
      ) : (
        <div className="overflow-x-auto rounded-[14px] border border-[#E2E8F0] bg-white">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                <th className="px-4 py-3">File</th>
                <th className="px-3 py-3">Direct recipients</th>
                <th className="px-3 py-3">Public link</th>
                <th className="px-3 py-3">Last updated</th>
                <th className="px-4 py-3 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {items.map((item) => {
                const viewerCount = item.permissions.filter((p) => p.role === "viewer").length;
                const editorCount = item.permissions.filter((p) => p.role === "editor").length;

                return (
                  <tr key={item.file.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => navigate(`/files/${item.file.id}/preview`)}
                        className="flex items-center gap-2.5 font-medium text-[#1E293B] hover:text-[#4F46E5] text-left"
                      >
                        <FileIcon mimeType={item.file.mime_type} filename={item.file.name} />
                        <span className="truncate max-w-[240px]">{item.file.name}</span>
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      {item.permissions.length === 0 ? (
                        <span className="text-xs text-[#64748B]">None</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {editorCount > 0 && (
                            <Badge variant="accent">{editorCount} Editor{editorCount > 1 ? "s" : ""}</Badge>
                          )}
                          {viewerCount > 0 && (
                            <Badge variant="neutral">{viewerCount} Viewer{viewerCount > 1 ? "s" : ""}</Badge>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3">
                      {item.activeLink ? (
                        <Badge variant="success">
                          <Globe className="h-3 w-3" />
                          Active
                        </Badge>
                      ) : (
                        <Badge variant="neutral">Disabled</Badge>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs text-[#64748B]">
                      {formatRelativeDate(item.file.updated_at)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setManagingFile({ id: item.file.id, name: item.file.name })}
                        >
                          <Settings2 className="h-3.5 w-3.5" />
                          Manage
                        </Button>
                        {item.permissions.length > 0 && (
                          <Button
                            variant="danger-outline"
                            size="sm"
                            onClick={() => setRevokeAllTarget(item)}
                          >
                            <ShieldOff className="h-3.5 w-3.5" />
                            Revoke all
                          </Button>
                        )}
                        {item.activeLink && (
                          <Button
                            variant="danger-outline"
                            size="sm"
                            onClick={() => setDisableLinkTarget(item)}
                          >
                            <Link2Off className="h-3.5 w-3.5" />
                            Disable link
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ShareModal
        fileId={managingFile?.id ?? null}
        fileName={managingFile?.name ?? ""}
        open={Boolean(managingFile)}
        onOpenChange={(open) => !open && setManagingFile(null)}
      />

      <ConfirmDialog
        open={Boolean(revokeAllTarget)}
        onOpenChange={(open) => !open && setRevokeAllTarget(null)}
        title="Revoke all direct access?"
        description={`All collaborators on "${revokeAllTarget?.file.name}" will immediately lose access.`}
        confirmLabel="Revoke all"
        destructive
        loading={busy}
        onConfirm={async () => {
          if (!revokeAllTarget) return;
          setBusy(true);
          try {
            await revokeAllAccess(revokeAllTarget.file.id);
            toast.success("All direct access revoked");
            setRevokeAllTarget(null);
            await refresh();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Failed to revoke access");
          } finally {
            setBusy(false);
          }
        }}
      />

      <ConfirmDialog
        open={Boolean(disableLinkTarget)}
        onOpenChange={(open) => !open && setDisableLinkTarget(null)}
        title="Disable public sharing link?"
        description={`Anyone with the public link for "${disableLinkTarget?.file.name}" will no longer be able to view or download it.`}
        confirmLabel="Disable link"
        destructive
        loading={busy}
        onConfirm={async () => {
          if (!disableLinkTarget) return;
          setBusy(true);
          try {
            await disablePublicLink(disableLinkTarget.file.id);
            toast.success("Public link disabled");
            setDisableLinkTarget(null);
            await refresh();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Failed to disable link");
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
