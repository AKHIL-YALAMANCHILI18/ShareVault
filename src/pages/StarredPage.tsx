import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Eye, Star } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/EmptyState";
import { FileIcon } from "@/components/common/FileIcon";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { formatBytes, formatRelativeDate } from "@/lib/utils";
import { downloadFile, fetchStarredFiles, toggleStar } from "@/services/filesService";

export function StarredPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: files = [], isLoading } = useQuery({
    queryKey: ["starred-files", user?.id],
    queryFn: () => fetchStarredFiles(user!.id),
    enabled: Boolean(user?.id),
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#1E293B]">Starred</h1>
        <p className="mt-1 text-sm text-[#64748B]">Important files you have pinned for quick access.</p>
      </div>

      {isLoading ? (
        <Skeleton className="h-40 w-full rounded-[14px]" />
      ) : files.length === 0 ? (
        <EmptyState
          icon={Star}
          title="No starred files"
          description="Click the star icon next to any file in My Files to pin it here."
        />
      ) : (
        <div className="overflow-x-auto rounded-[14px] border border-[#E2E8F0] bg-white">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                <th className="px-4 py-3">Name</th>
                <th className="px-3 py-3">Last modified</th>
                <th className="px-3 py-3">Size</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {files.map((file) => (
                <tr key={file.id} className="hover:bg-[#F8FAFC]">
                  <td className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => navigate(`/files/${file.id}/preview`)}
                      className="flex items-center gap-2.5 font-medium text-[#1E293B] hover:text-[#4F46E5]"
                    >
                      <FileIcon mimeType={file.mime_type} filename={file.name} />
                      <span className="truncate max-w-[260px]">{file.name}</span>
                    </button>
                  </td>
                  <td className="px-3 py-3 text-xs text-[#64748B]">{formatRelativeDate(file.updated_at)}</td>
                  <td className="px-3 py-3 text-xs text-[#64748B]">{formatBytes(file.size_bytes)}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <Button variant="ghost" size="icon-sm" onClick={() => navigate(`/files/${file.id}/preview`)} aria-label={`Preview ${file.name}`}>
                        <Eye className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => downloadFile(file.id, file.name).catch((e) => toast.error(e.message))}
                        aria-label={`Download ${file.name}`}
                      >
                        <Download className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={async () => {
                          if (!user) return;
                          await toggleStar(user.id, file.id, true);
                          await queryClient.invalidateQueries({ queryKey: ["starred-files"] });
                          await queryClient.invalidateQueries({ queryKey: ["my-files"] });
                        }}
                        aria-label={`Unstar ${file.name}`}
                      >
                        <Star className="h-4 w-4 fill-[#D97706] text-[#D97706]" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
