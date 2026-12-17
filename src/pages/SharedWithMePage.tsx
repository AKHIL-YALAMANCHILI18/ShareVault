import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Eye, Pencil, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/EmptyState";
import { FileIcon } from "@/components/common/FileIcon";
import { NameDialog } from "@/components/files/FileDialogs";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { MAX_FILE_SIZE_BYTES } from "@/lib/constants";
import { formatBytes, formatRelativeDate } from "@/lib/utils";
import {
  downloadFile,
  fetchSharedWithMe,
  renameFile,
  uploadFile,
} from "@/services/filesService";
import type { FileWithMeta } from "@/types/database";

export function SharedWithMePage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [renamingFile, setRenamingFile] = useState<FileWithMeta | null>(null);
  const [replacingFileId, setReplacingFileId] = useState<string | null>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const { data: files = [], isLoading } = useQuery({
    queryKey: ["shared-with-me", user?.id],
    queryFn: () => fetchSharedWithMe(user!.id),
    enabled: Boolean(user?.id),
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  const handleReplaceUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    e.target.value = "";
    const targetId = replacingFileId;
    setReplacingFileId(null);

    if (!selected || !targetId) return;
    if (selected.size > MAX_FILE_SIZE_BYTES) {
      toast.error("File exceeds 10 MB limit.");
      return;
    }

    try {
      await uploadFile(selected, { fileId: targetId });
      toast.success("New version uploaded");
      await queryClient.invalidateQueries({ queryKey: ["shared-with-me"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Unable to replace file");
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#1E293B]">Shared with Me</h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Files other users have directly shared with your account.
        </p>
      </div>

      <input
        ref={replaceInputRef}
        type="file"
        className="hidden"
        onChange={handleReplaceUpload}
      />

      {isLoading ? (
        <div className="space-y-2 rounded-[14px] border border-[#E2E8F0] bg-white p-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : files.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No files shared with you"
          description="When someone shares a file with your email address, it will appear here."
        />
      ) : (
        <div className="overflow-x-auto rounded-[14px] border border-[#E2E8F0] bg-white">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                <th className="px-4 py-3">Name</th>
                <th className="px-3 py-3">Owner</th>
                <th className="px-3 py-3">Shared</th>
                <th className="px-3 py-3">Last modified</th>
                <th className="px-3 py-3">Size</th>
                <th className="px-3 py-3">Your role</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {files.map((file) => {
                const isEditor = file.role === "editor";
                return (
                  <tr key={file.id} className="hover:bg-[#F8FAFC] transition-colors">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => navigate(`/files/${file.id}/preview`)}
                        className="flex items-center gap-2.5 font-medium text-[#1E293B] hover:text-[#4F46E5] text-left"
                      >
                        <FileIcon mimeType={file.mime_type} filename={file.name} />
                        <span className="truncate max-w-[240px]">{file.name}</span>
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex items-center gap-2">
                        <Avatar src={file.owner_avatar} name={file.owner_name ?? "Owner"} size="sm" />
                        <span className="text-xs text-[#475569]">{file.owner_name}</span>
                      </div>
                    </td>
                    <td className="px-3 py-3 text-xs text-[#64748B]">
                      {file.shared_at ? formatRelativeDate(file.shared_at) : "—"}
                    </td>
                    <td className="px-3 py-3 text-xs text-[#64748B]">
                      {formatRelativeDate(file.updated_at)}
                    </td>
                    <td className="px-3 py-3 text-xs text-[#64748B]">{formatBytes(file.size_bytes)}</td>
                    <td className="px-3 py-3">
                      <Badge variant={isEditor ? "accent" : "neutral"} className="capitalize">
                        {file.role}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => navigate(`/files/${file.id}/preview`)}
                          aria-label={`Preview ${file.name}`}
                          title="Preview"
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={async () => {
                            try {
                              await downloadFile(file.id, file.name);
                            } catch (err) {
                              toast.error(err instanceof Error ? err.message : "Download failed");
                            }
                          }}
                          aria-label={`Download ${file.name}`}
                          title="Download"
                        >
                          <Download className="h-4 w-4" />
                        </Button>
                        {isEditor && (
                          <>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => setRenamingFile(file)}
                              aria-label={`Rename ${file.name}`}
                              title="Rename"
                            >
                              <Pencil className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => {
                                setReplacingFileId(file.id);
                                replaceInputRef.current?.click();
                              }}
                              aria-label={`Replace ${file.name}`}
                              title="Upload new version"
                            >
                              <Upload className="h-4 w-4" />
                            </Button>
                          </>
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

      <NameDialog
        open={Boolean(renamingFile)}
        onOpenChange={(open) => !open && setRenamingFile(null)}
        title="Rename shared file"
        initialValue={renamingFile?.name ?? ""}
        confirmLabel="Rename"
        mode="file"
        onSubmit={async (name) => {
          if (!renamingFile) return;
          await renameFile(renamingFile.id, name);
          toast.success("File renamed");
          await queryClient.invalidateQueries({ queryKey: ["shared-with-me"] });
        }}
      />
    </div>
  );
}
