import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Clock, Download, ShieldAlert, ShieldOff } from "lucide-react";
import { toast } from "sonner";
import { FileIcon } from "@/components/common/FileIcon";
import { Logo } from "@/components/common/Logo";
import { FilePreviewRenderer } from "@/components/files/FilePreviewRenderer";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { isPreviewSupported } from "@/lib/constants";
import { formatBytes, formatDateTime } from "@/lib/utils";
import {
  fetchPublicFileBlob,
  fetchPublicFileMeta,
  PublicShareError,
  type PublicFileMeta,
} from "@/services/sharingService";

function extractTokenFromHash(hash: string): string {
  const clean = hash.replace(/^#/, "");
  const params = new URLSearchParams(clean);
  return params.get("token")?.trim() ?? "";
}

export function PublicSharePage() {
  const location = useLocation();
  const rawToken = extractTokenFromHash(location.hash);

  const [meta, setMeta] = useState<PublicFileMeta | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState<{ code: string; message: string } | null>(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (!rawToken) {
      setErrorState({
        code: "INVALID_LINK",
        message: "This sharing link is missing a valid access token.",
      });
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    setErrorState(null);

    fetchPublicFileMeta(rawToken)
      .then(async (data) => {
        if (!active) return;
        setMeta(data);
        if (isPreviewSupported(data.file.mime_type, data.file.name)) {
          try {
            const { blob: previewBlob } = await fetchPublicFileBlob(rawToken, "preview");
            if (active) setBlob(previewBlob);
          } catch {
            // Preview failure still allows download
          }
        }
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof PublicShareError) {
          setErrorState({ code: err.code, message: err.message });
        } else {
          setErrorState({
            code: "INVALID_LINK",
            message: "Unable to verify this sharing link.",
          });
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [rawToken]);

  const handleDownload = async () => {
    if (!rawToken || !meta) return;
    setDownloading(true);
    try {
      const { blob: fileBlob } = await fetchPublicFileBlob(rawToken, "download");
      const url = URL.createObjectURL(fileBlob);
      try {
        const a = document.createElement("a");
        a.href = url;
        a.download = meta.file.name;
        document.body.appendChild(a);
        a.click();
        a.remove();
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      toast.success("Download started");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Download failed");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#1E293B]">
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <Button asChild variant="outline" size="sm">
            <Link to="/auth/sign-in">Sign in to ShareVault</Link>
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {loading ? (
          <div className="space-y-4">
            <Skeleton className="h-14 w-full rounded-[14px]" />
            <Skeleton className="h-[380px] w-full rounded-[14px]" />
          </div>
        ) : errorState ? (
          <div className="mx-auto max-w-md rounded-[14px] border border-[#E2E8F0] bg-white p-8 text-center shadow-xs">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[#FEF2F2] text-[#DC2626]">
              {errorState.code === "EXPIRED_LINK" ? (
                <Clock className="h-6 w-6" />
              ) : errorState.code === "REVOKED_LINK" ? (
                <ShieldOff className="h-6 w-6" />
              ) : (
                <ShieldAlert className="h-6 w-6" />
              )}
            </div>
            <h1 className="text-lg font-semibold text-[#1E293B]">
              {errorState.code === "EXPIRED_LINK"
                ? "Link expired"
                : errorState.code === "REVOKED_LINK"
                ? "Link revoked"
                : errorState.code === "FILE_UNAVAILABLE"
                ? "File no longer available"
                : "Invalid sharing link"}
            </h1>
            <p className="mt-2 text-sm text-[#64748B]">{errorState.message}</p>
          </div>
        ) : meta ? (
          <div className="space-y-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between rounded-[14px] border border-[#E2E8F0] bg-white p-5">
              <div className="flex items-center gap-3 min-w-0">
                <FileIcon mimeType={meta.file.mime_type} filename={meta.file.name} className="h-6 w-6" />
                <div className="min-w-0">
                  <h1 className="truncate text-lg font-semibold text-[#1E293B]">{meta.file.name}</h1>
                  <p className="text-xs text-[#64748B]">
                    {meta.file.mime_type} · {formatBytes(meta.file.size_bytes)}
                    {meta.expires_at ? ` · Expires ${formatDateTime(meta.expires_at)}` : ""}
                  </p>
                </div>
              </div>
              <Button onClick={handleDownload} disabled={downloading} className="shrink-0">
                <Download className="h-4 w-4" />
                {downloading ? "Downloading..." : "Download"}
              </Button>
            </div>

            <FilePreviewRenderer
              blob={blob}
              filename={meta.file.name}
              mimeType={meta.file.mime_type}
              sizeBytes={meta.file.size_bytes}
              onDownload={handleDownload}
              downloading={downloading}
            />
          </div>
        ) : null}
      </main>
    </div>
  );
}
