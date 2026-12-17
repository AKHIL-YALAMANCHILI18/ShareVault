import {
  File,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  Presentation,
} from "lucide-react";
import { getFileCategory } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface FileIconProps {
  mimeType: string;
  filename: string;
  className?: string;
}

export function FileIcon({ mimeType, filename, className }: FileIconProps) {
  const category = getFileCategory(mimeType, filename);

  switch (category) {
    case "image":
      return <FileImage className={cn("h-4 w-4 text-[#059669] shrink-0", className)} />;
    case "pdf":
      return <FileText className={cn("h-4 w-4 text-[#DC2626] shrink-0", className)} />;
    case "spreadsheet":
      return <FileSpreadsheet className={cn("h-4 w-4 text-[#059669] shrink-0", className)} />;
    case "presentation":
      return <Presentation className={cn("h-4 w-4 text-[#D97706] shrink-0", className)} />;
    case "text":
      return <FileCode2 className={cn("h-4 w-4 text-[#6366F1] shrink-0", className)} />;
    case "document":
      return <FileText className={cn("h-4 w-4 text-[#4F46E5] shrink-0", className)} />;
    default:
      return <File className={cn("h-4 w-4 text-[#64748B] shrink-0", className)} />;
  }
}
