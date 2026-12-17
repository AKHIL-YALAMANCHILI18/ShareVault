import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Download, Eye, Search } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/common/EmptyState";
import { FileIcon } from "@/components/common/FileIcon";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/contexts/AuthContext";
import { getFileCategory } from "@/lib/constants";
import { formatBytes, formatRelativeDate } from "@/lib/utils";
import { downloadFile, searchAccessibleFiles } from "@/services/filesService";

export function SearchPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialQuery = searchParams.get("q") ?? "";

  const [query, setQuery] = useState(initialQuery);
  const [typeFilter, setTypeFilter] = useState("all");
  const [ownerFilter, setOwnerFilter] = useState("all");

  const activeQuery = searchParams.get("q") ?? "";

  const { data: results = [], isLoading } = useQuery({
    queryKey: ["search-files", user?.id, activeQuery],
    queryFn: () => searchAccessibleFiles(user!.id, activeQuery),
    enabled: Boolean(user?.id && activeQuery.trim()),
  });

  const filtered = useMemo(() => {
    return results.filter((f) => {
      if (typeFilter !== "all" && getFileCategory(f.mime_type, f.name) !== typeFilter) return false;
      if (ownerFilter === "mine" && f.owner_id !== user?.id) return false;
      if (ownerFilter === "shared" && f.owner_id === user?.id) return false;
      return true;
    });
  }, [results, typeFilter, ownerFilter, user?.id]);

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#1E293B]">Search</h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Search across files you own or have permission to access.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setSearchParams(query.trim() ? { q: query.trim() } : {});
        }}
        className="flex flex-col sm:flex-row gap-2.5 rounded-[12px] border border-[#E2E8F0] bg-white p-3"
      >
        <Input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by filename..."
          aria-label="Search files"
          className="flex-1"
        />
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-full sm:w-36" aria-label="Filter by type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            <SelectItem value="document">Documents</SelectItem>
            <SelectItem value="pdf">PDFs</SelectItem>
            <SelectItem value="image">Images</SelectItem>
            <SelectItem value="text">Text &amp; Markdown</SelectItem>
          </SelectContent>
        </Select>
        <Select value={ownerFilter} onValueChange={setOwnerFilter}>
          <SelectTrigger className="w-full sm:w-36" aria-label="Filter by ownership">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All accessible</SelectItem>
            <SelectItem value="mine">Owned by me</SelectItem>
            <SelectItem value="shared">Shared with me</SelectItem>
          </SelectContent>
        </Select>
        <Button type="submit">Search</Button>
      </form>

      {!activeQuery.trim() ? (
        <EmptyState
          icon={Search}
          title="Enter a search term"
          description="Type a filename above to search across your accessible files."
        />
      ) : isLoading ? (
        <Skeleton className="h-40 w-full rounded-[14px]" />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No matching files"
          description={`No accessible files matched "${activeQuery}".`}
        />
      ) : (
        <div className="overflow-x-auto rounded-[14px] border border-[#E2E8F0] bg-white">
          <table className="w-full min-w-[540px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                <th className="px-4 py-3">Name</th>
                <th className="px-3 py-3">Ownership</th>
                <th className="px-3 py-3">Last modified</th>
                <th className="px-3 py-3">Size</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filtered.map((file) => (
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
                  <td className="px-3 py-3">
                    <Badge variant={file.owner_id === user?.id ? "accent" : "neutral"}>
                      {file.owner_id === user?.id ? "Owned" : "Shared"}
                    </Badge>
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
