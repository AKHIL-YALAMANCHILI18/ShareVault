import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Download, Edit3, Save, Share2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { FileIcon } from "@/components/common/FileIcon";
import { FilePreviewRenderer } from "@/components/files/FilePreviewRenderer";
import { ShareModal } from "@/components/sharing/ShareModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { getFileCategory, isPreviewSupported, MAX_FILE_SIZE_BYTES } from "@/lib/constants";
import { formatBytes, formatDateTime } from "@/lib/utils";
import {
  downloadFile,
  fetchFileById,
  fetchFileContentBlob,
  uploadFile,
} from "@/services/filesService";

export function FilePreviewPage() {
  const { fileId } = useParams<{ fileId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const [blob, setBlob] = useState<Blob | null>(null);
  const [contentError, setContentError] = useState<string | null>(null);
  const [loadingContent, setLoadingContent] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [editingText, setEditingText] = useState(false);
  const [draftText, setDraftText] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const { data: file, isLoading: loadingMeta } = useQuery({
    queryKey: ["file-detail", fileId, user?.id],
    queryFn: () => fetchFileById(user!.id, fileId!),
    enabled: Boolean(user?.id && fileId),
  });

  useEffect(() => {
    if (!file || file.deleted_at) return;
    if (!isPreviewSupported(file.mime_type, file.name)) return;

    let active = true;
    setLoadingContent(true);
    setContentError(null);

    fetchFileContentBlob(file.id, "preview")
      .then(({ blob: fetched }) => {
        if (active) setBlob(fetched);
      })
      .catch((err) => {
        if (active) setContentError(err instanceof Error ? err.message : "Failed to load preview");
      })
      .finally(() => {
        if (active) setLoadingContent(false);
      });

    return () => {
      active = false;
    };
  }, [file?.id, file?.current_version_id, file?.deleted_at, file?.mime_type, file?.name]);

  const handleDownload = async () => {
    if (!file) return;
    setDownloading(true);
    try {
      await downloadFile(file.id, file.name);
      toast.success("Download started");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Download failed");
    } finally {
      setDownloading(false);
    }
  };

  const handleReplaceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0];
    e.target.value = "";
    if (!selected || !file) return;
    if (selected.size > MAX_FILE_SIZE_BYTES) {
      toast.error("File exceeds the 10 MB limit.");
      return;
    }

    setSavingEdit(true);
    try {
      await uploadFile(selected, { fileId: file.id });
      toast.success("New file version uploaded");
      await queryClient.invalidateQueries({ queryKey: ["file-detail", file.id] });
      await queryClient.invalidateQueries({ queryKey: ["my-files"] });
      await queryClient.invalidateQueries({ queryKey: ["shared-with-me"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to replace file");
    } finally {
      setSavingEdit(false);
    }
  };

  const startInlineEdit = async () => {
    if (!blob) return;
    const text = await blob.text();
    setDraftText(text);
    setEditingText(true);
  };

  const saveInlineEdit = async () => {
    if (!file) return;
    setSavingEdit(true);
    try {
      const updatedFile = new File([draftText], file.name, {
        type: file.mime_type || "text/plain",
      });
      await uploadFile(updatedFile, { fileId: file.id });
      toast.success("Changes saved as new version");
      setEditingText(false);
      await queryClient.invalidateQueries({ queryKey: ["file-detail", file.id] });
      await queryClient.invalidateQueries({ queryKey: ["shared-with-me"] });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save changes");
    } finally {
      setSavingEdit(false);
    }
  };

  if (loadingMeta) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-9 w-48" />
        <Skeleton className="h-[420px] w-full rounded-[14px]" />
      </div>
    );
  }

  if (!file || file.deleted_at) {
    return (
      <div className="rounded-[14px] border border-[#E2E8F0] bg-white p-10 text-center">
        <h2 className="text-base font-semibold text-[#1E293B]">File not accessible</h2>
        <p className="mt-1 text-sm text-[#64748B]">
          This file does not exist, has been moved to trash, or your access was revoked.
        </p>
        <Button variant="outline" className="mt-4" onClick={() => navigate(-1)}>
          <ArrowLeft className="h-4 w-4" />
          Go back
        </Button>
      </div>
    );
  }

  const canEdit = file.role === "owner" || file.role === "editor";
  const isTextFile = getFileCategory(file.mime_type, file.name) === "text";

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3 min-w-0">
          <Button variant="outline" size="icon-sm" onClick={() => navigate(-1)} aria-label="Back">
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <FileIcon mimeType={file.mime_type} filename={file.name} className="h-5 w-5" />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-lg font-semibold text-[#1E293B]">{file.name}</h1>
              <Badge variant={file.role === "owner" ? "accent" : "neutral"} className="capitalize">
                {file.role}
              </Badge>
            </div>
            <p className="text-xs text-[#64748B]">
              {formatBytes(file.size_bytes)} · Updated {formatDateTime(file.updated_at)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canEdit && isTextFile && !editingText && blob && (
            <Button variant="outline" size="sm" onClick={startInlineEdit}>
              <Edit3 className="h-4 w-4" />
              Edit text
            </Button>
          )}
          {canEdit && (
            <>
              <input
                ref={replaceInputRef}
                type="file"
                className="hidden"
                onChange={handleReplaceFile}
              />
              <Button
                variant="outline"
                size="sm"
                onClick={() => replaceInputRef.current?.click()}
                disabled={savingEdit}
              >
                <Upload className="h-4 w-4" />
                Replace
              </Button>
            </>
          )}
          {file.role === "owner" && (
            <Button variant="outline" size="sm" onClick={() => setShareOpen(true)}>
              <Share2 className="h-4 w-4" />
              Share
            </Button>
          )}
          <Button size="sm" onClick={handleDownload} disabled={downloading}>
            <Download className="h-4 w-4" />
            {downloading ? "Downloading..." : "Download"}
          </Button>
        </div>
      </div>

      {contentError && (
        <div className="rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-4 text-sm text-[#DC2626]">
          {contentError}
        </div>
      )}

      {editingText ? (
        <div className="space-y-3 rounded-[14px] border border-[#E2E8F0] bg-white p-4">
          <textarea
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            rows={18}
            aria-label="Edit file content"
            className="w-full rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 font-mono text-xs leading-relaxed text-[#1E293B] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setEditingText(false)} disabled={savingEdit}>
              <X className="h-4 w-4" />
              Cancel
            </Button>
            <Button size="sm" onClick={saveInlineEdit} disabled={savingEdit}>
              <Save className="h-4 w-4" />
              {savingEdit ? "Saving..." : "Save new version"}
            </Button>
          </div>
        </div>
      ) : loadingContent ? (
        <Skeleton className="h-[440px] w-full rounded-[14px]" />
      ) : (
        <FilePreviewRenderer
          blob={blob}
          filename={file.name}
          mimeType={file.mime_type}
          sizeBytes={file.size_bytes}
          onDownload={handleDownload}
          downloading={downloading}
        />
      )}

      {file.role === "owner" && (
        <ShareModal
          fileId={file.id}
          fileName={file.name}
          open={shareOpen}
          onOpenChange={setShareOpen}
        />
      )}
    </div>
  );
}
