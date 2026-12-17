import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { EmptyState } from "@/components/common/EmptyState";
import { FileIcon } from "@/components/common/FileIcon";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { formatBytes, formatRelativeDate } from "@/lib/utils";
import { fetchTrashFiles, permanentDeleteFile, restoreFile } from "@/services/filesService";
import type { FileWithMeta } from "@/types/database";

export function TrashPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [deleteTarget, setDeleteTarget] = useState<FileWithMeta | null>(null);
  const [busy, setBusy] = useState(false);

  const { data: files = [], isLoading } = useQuery({
    queryKey: ["trash-files", user?.id],
    queryFn: () => fetchTrashFiles(user!.id),
    enabled: Boolean(user?.id),
  });

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ["trash-files"] });
    await queryClient.invalidateQueries({ queryKey: ["my-files"] });
    await queryClient.invalidateQueries({ queryKey: ["storage-used"] });
    await queryClient.invalidateQueries({ queryKey: ["activity-logs"] });
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#1E293B]">Trash</h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Trashed files are inaccessible to recipients and public links. Restored files remain private until shared again.
        </p>
      </div>

      {isLoading ? (
        <Skeleton className="h-40 w-full rounded-[14px]" />
      ) : files.length === 0 ? (
        <EmptyState
          icon={Trash2}
          title="Trash is empty"
          description="Files you move to trash will appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded-[14px] border border-[#E2E8F0] bg-white">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                <th className="px-4 py-3">Name</th>
                <th className="px-3 py-3">Deleted</th>
                <th className="px-3 py-3">Size</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {files.map((file) => (
                <tr key={file.id} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2.5 font-medium text-[#1E293B]">
                      <FileIcon mimeType={file.mime_type} filename={file.name} />
                      <span className="truncate max-w-[260px]">{file.name}</span>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs text-[#64748B]">
                    {file.deleted_at ? formatRelativeDate(file.deleted_at) : "—"}
                  </td>
                  <td className="px-3 py-3 text-xs text-[#64748B]">{formatBytes(file.size_bytes)}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={async () => {
                          try {
                            await restoreFile(file.id);
                            toast.success(`Restored "${file.name}" (set to private)`);
                            await refresh();
                          } catch (err) {
                            toast.error(err instanceof Error ? err.message : "Restore failed");
                          }
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restore
                      </Button>
                      <Button
                        variant="danger-outline"
                        size="sm"
                        onClick={() => setDeleteTarget(file)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete forever
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Permanently delete file?"
        description={`"${deleteTarget?.name}" and all of its stored versions will be permanently erased. This cannot be undone.`}
        confirmLabel="Delete forever"
        destructive
        loading={busy}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setBusy(true);
          try {
            await permanentDeleteFile(deleteTarget.id);
            toast.success("File permanently deleted");
            setDeleteTarget(null);
            await refresh();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : "Failed to delete file");
          } finally {
            setBusy(false);
          }
        }}
      />
    </div>
  );
}
