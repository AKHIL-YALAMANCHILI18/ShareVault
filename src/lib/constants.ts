export const MAX_FILE_SIZE_BYTES = Number(
  import.meta.env.VITE_MAX_FILE_SIZE_BYTES ?? 10 * 1024 * 1024
); // Default: 10 MB

export const DEFAULT_STORAGE_QUOTA_BYTES = Number(
  import.meta.env.VITE_DEFAULT_STORAGE_QUOTA_BYTES ?? 100 * 1024 * 1024
); // Default: 100 MB

export const APP_URL =
  (import.meta.env.VITE_APP_URL as string | undefined)?.replace(/\/$/, "") ||
  (typeof window !== "undefined" ? window.location.origin : "http://localhost:5173");

export const ALLOWED_FILE_EXTENSIONS = [
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "gif",
  "txt",
  "md",
  "csv",
  "json",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "ppt",
  "pptx",
] as const;

export type FileCategory = "image" | "pdf" | "text" | "spreadsheet" | "presentation" | "document" | "other";

export function getFileCategory(mimeType: string, filename: string): FileCategory {
  const lowerMime = mimeType.toLowerCase();
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";

  if (lowerMime.startsWith("image/") && !lowerMime.includes("svg")) {
    return "image";
  }
  if (lowerMime === "application/pdf" || ext === "pdf") {
    return "pdf";
  }
  if (
    lowerMime.startsWith("text/") ||
    lowerMime === "application/json" ||
    ["txt", "md", "csv", "json"].includes(ext)
  ) {
    return "text";
  }
  if (
    lowerMime.includes("spreadsheet") ||
    lowerMime.includes("excel") ||
    ["xls", "xlsx"].includes(ext)
  ) {
    return "spreadsheet";
  }
  if (
    lowerMime.includes("presentation") ||
    lowerMime.includes("powerpoint") ||
    ["ppt", "pptx"].includes(ext)
  ) {
    return "presentation";
  }
  if (
    lowerMime.includes("wordprocessing") ||
    lowerMime.includes("msword") ||
    ["doc", "docx"].includes(ext)
  ) {
    return "document";
  }
  return "other";
}

export function isPreviewSupported(mimeType: string, filename: string): boolean {
  const cat = getFileCategory(mimeType, filename);
  return cat === "image" || cat === "pdf" || cat === "text";
}

export function isMarkdownFile(mimeType: string, filename: string): boolean {
  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  return mimeType.toLowerCase() === "text/markdown" || ext === "md";
}
