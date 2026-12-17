import { useEffect, useMemo, useState } from "react";
import DOMPurify from "dompurify";
import { marked } from "marked";
import { Download, FileWarning } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getFileCategory, isMarkdownFile } from "@/lib/constants";
import { formatBytes } from "@/lib/utils";

interface FilePreviewRendererProps {
  blob: Blob | null;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  onDownload: () => void;
  downloading?: boolean;
}

export function FilePreviewRenderer({
  blob,
  filename,
  mimeType,
  sizeBytes,
  onDownload,
  downloading = false,
}: FilePreviewRendererProps) {
  const category = getFileCategory(mimeType, filename);
  const isMd = isMarkdownFile(mimeType, filename);
  const [textContent, setTextContent] = useState<string>("");
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!blob) {
      return;
    }

    if (category === "text") {
      blob.text().then(setTextContent).catch(() => setTextContent("Unable to read text content."));
      return;
    }

    if (category === "image" || category === "pdf") {
      const url = URL.createObjectURL(blob);
      const id = setTimeout(() => setObjectUrl(url), 0);
      return () => {
        clearTimeout(id);
        URL.revokeObjectURL(url);
      };
    }
  }, [blob, category]);

  const activeText = blob ? textContent : "";
  const activeUrl = blob ? objectUrl : null;

  const sanitizedMarkdownHtml = useMemo(() => {
    if (!isMd || !activeText) return "";
    const rawHtml = marked.parse(activeText, { async: false }) as string;
    return DOMPurify.sanitize(rawHtml, { USE_PROFILES: { html: true } });
  }, [isMd, activeText]);

  if (category === "image" && activeUrl) {
    return (
      <div className="flex items-center justify-center rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 min-h-[360px]">
        <img
          src={activeUrl}
          alt={filename}
          className="max-h-[70vh] max-w-full rounded-[8px] object-contain shadow-xs"
        />
      </div>
    );
  }

  if (category === "pdf" && activeUrl) {
    return (
      <div className="overflow-hidden rounded-[12px] border border-[#E2E8F0] bg-white">
        <iframe
          src={activeUrl}
          title={`Preview of ${filename}`}
          className="h-[72vh] w-full"
        />
      </div>
    );
  }

  if (category === "text") {
    if (isMd) {
      return (
        <div
          className="prose prose-slate max-w-none rounded-[12px] border border-[#E2E8F0] bg-white p-6 text-sm leading-relaxed text-[#1E293B] [&_h1]:text-xl [&_h1]:font-semibold [&_h1]:mb-3 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:mt-5 [&_h2]:mb-2 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_code]:rounded [&_code]:bg-[#F1F5F9] [&_code]:px-1.5 [&_code]:py-0.5 [&_pre]:rounded-[8px] [&_pre]:bg-[#F8FAFC] [&_pre]:p-3 [&_pre]:overflow-x-auto"
          dangerouslySetInnerHTML={{ __html: sanitizedMarkdownHtml }}
        />
      );
    }

    return (
      <pre className="max-h-[70vh] overflow-auto rounded-[12px] border border-[#E2E8F0] bg-white p-5 font-mono text-xs leading-relaxed text-[#1E293B] whitespace-pre-wrap break-words">
        {activeText}
      </pre>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center rounded-[14px] border border-[#E2E8F0] bg-white px-6 py-16 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-[12px] bg-[#F1F5F9] text-[#64748B]">
        <FileWarning className="h-6 w-6" />
      </div>
      <h3 className="text-base font-semibold text-[#1E293B]">Preview not available</h3>
      <p className="mt-1 max-w-md text-sm text-[#64748B]">
        {filename} ({mimeType || "Unknown format"}, {formatBytes(sizeBytes)}) cannot be previewed directly in the browser.
      </p>
      <Button onClick={onDownload} disabled={downloading} className="mt-5">
        <Download className="h-4 w-4" />
        {downloading ? "Downloading..." : "Download file"}
      </Button>
    </div>
  );
}
