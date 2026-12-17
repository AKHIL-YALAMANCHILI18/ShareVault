import React, { useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownUp,
  ChevronRight,
  Download,
  Eye,
  Folder,
  FolderInput,
  FolderOpen,
  FolderPlus,
  Globe,
  Info,
  LayoutGrid,
  List,
  MoreHorizontal,
  Pencil,
  Share2,
  Star,
  Trash2,
  Upload,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { EmptyState } from "@/components/common/EmptyState";
import { FileIcon } from "@/components/common/FileIcon";
import { FileDetailsDialog, MoveFileDialog, NameDialog } from "@/components/files/FileDialogs";
import { ShareModal } from "@/components/sharing/ShareModal";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { getFileCategory, MAX_FILE_SIZE_BYTES } from "@/lib/constants";
import { formatBytes, formatRelativeDate } from "@/lib/utils";
import {
  createFolder,
  deleteFolder,
  downloadFile,
  fetchAllMyFolders,
  fetchFolderBreadcrumbs,
  fetchMyFiles,
  moveFile,
  renameFile,
  renameFolder,
  toggleStar,
  trashFile,
  uploadFile,
} from "@/services/filesService";
import type { FileViewMode, FileWithMeta, FolderRecord } from "@/types/database";

type SortKey = "name" | "updated_at" | "size_bytes";

export function MyFilesPage() {
  const { user, profile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const currentFolderId = searchParams.get("folder");

  const [viewMode, setViewMode] = useState<FileViewMode>(profile?.default_view ?? "list");
  const [filterText, setFilterText] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [sortBy, setSortBy] = useState<SortKey>("updated_at");
  const [sortAsc, setSortAsc] = useState(false);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Dialog states
  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [renamingFile, setRenamingFile] = useState<FileWithMeta | null>(null);
  const [renamingFolder, setRenamingFolder] = useState<FolderRecord | null>(null);
  const [movingFile, setMovingFile] = useState<FileWithMeta | null>(null);
  const [detailsFile, setDetailsFile] = useState<FileWithMeta | null>(null);
  const [sharingFile, setSharingFile] = useState<FileWithMeta | null>(null);
  const [trashingFile, setTrashingFile] = useState<FileWithMeta | null>(null);
  const [bulkTrashOpen, setBulkTrashOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["my-files", user?.id, currentFolderId],
    queryFn: () => fetchMyFiles(user!.id, currentFolderId),
    enabled: Boolean(user?.id),
  });

  const { data: breadcrumbs = [] } = useQuery({
    queryKey: ["folder-breadcrumbs", currentFolderId],
    queryFn: () => fetchFolderBreadcrumbs(currentFolderId),
    enabled: Boolean(currentFolderId),
  });

  const { data: allFolders = [] } = useQuery({
    queryKey: ["all-folders", user?.id],
    queryFn: () => fetchAllMyFolders(user!.id),
    enabled: Boolean(user?.id && movingFile),
  });

  const refreshFiles = async () => {
    await queryClient.invalidateQueries({ queryKey: ["my-files"] });
    await queryClient.invalidateQueries({ queryKey: ["storage-used"] });
    await queryClient.invalidateQueries({ queryKey: ["all-folders"] });
    await queryClient.invalidateQueries({ queryKey: ["activity-logs"] });
  };

  const handleUploadFiles = async (incoming: File[]) => {
    if (incoming.length === 0) return;
    setUploading(true);
    let uploaded = 0;

    for (const file of incoming) {
      if (file.size > MAX_FILE_SIZE_BYTES) {
        toast.error(`"${file.name}" exceeds the ${Math.round(MAX_FILE_SIZE_BYTES / (1024 * 1024))} MB limit.`);
        continue;
      }
      try {
        await uploadFile(file, { folderId: currentFolderId });
        uploaded += 1;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : `Failed to upload ${file.name}`);
      }
    }

    setUploading(false);
    if (uploaded > 0) {
      toast.success(`Uploaded ${uploaded} file${uploaded > 1 ? "s" : ""}`);
      await refreshFiles();
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const dropped = Array.from(e.dataTransfer.files ?? []);
    await handleUploadFiles(dropped);
  };

  const filteredFolders = useMemo(() => {
    const folders = data?.folders ?? [];
    const q = filterText.trim().toLowerCase();
    return folders.filter((f) => !q || f.name.toLowerCase().includes(q));
  }, [data?.folders, filterText]);

  const filteredFiles = useMemo(() => {
    const files = data?.files ?? [];
    const q = filterText.trim().toLowerCase();

    return files
      .filter((f) => {
        if (q && !f.name.toLowerCase().includes(q)) return false;
        if (typeFilter !== "all") {
          const cat = getFileCategory(f.mime_type, f.name);
          if (cat !== typeFilter) return false;
        }
        return true;
      })
      .sort((a, b) => {
        let cmp = 0;
        if (sortBy === "name") cmp = a.name.localeCompare(b.name);
        else if (sortBy === "size_bytes") cmp = a.size_bytes - b.size_bytes;
        else cmp = new Date(a.updated_at).getTime() - new Date(b.updated_at).getTime();
        return sortAsc ? cmp : -cmp;
      });
  }, [data?.files, filterText, typeFilter, sortBy, sortAsc]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selectedIds.size === filteredFiles.length && filteredFiles.length > 0) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(filteredFiles.map((f) => f.id)));
    }
  };

  const handleBulkDownload = async () => {
    const targets = filteredFiles.filter((f) => selectedIds.has(f.id));
    if (targets.length === 0) return;
    setBulkBusy(true);
    let count = 0;
    for (const file of targets) {
      try {
        await downloadFile(file.id, file.name);
        count += 1;
      } catch (err) {
        toast.error(`Failed to download ${file.name}`);
      }
    }
    setBulkBusy(false);
    if (count > 0) toast.success(`Started download for ${count} file${count > 1 ? "s" : ""}`);
  };

  const handleBulkTrash = async () => {
    const targets = Array.from(selectedIds);
    if (targets.length === 0) return;
    setBulkBusy(true);
    let count = 0;
    for (const id of targets) {
      try {
        await trashFile(id);
        count += 1;
      } catch {
        // continue remaining
      }
    }
    setBulkBusy(false);
    setBulkTrashOpen(false);
    setSelectedIds(new Set());
    if (count > 0) {
      toast.success(`Moved ${count} file${count > 1 ? "s" : ""} to trash`);
      await refreshFiles();
    }
  };

  const openFolder = (folderId: string | null) => {
    setSelectedIds(new Set());
    if (folderId) setSearchParams({ folder: folderId });
    else setSearchParams({});
  };

  return (
    <div
      className="space-y-5"
      onDragOver={(e) => {
        e.preventDefault();
        setDragActive(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragActive(false);
      }}
      onDrop={handleDrop}
    >
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-[#1E293B]">My Files</h1>
          <nav aria-label="Folder breadcrumbs" className="mt-1 flex flex-wrap items-center gap-1 text-xs text-[#64748B]">
            <button
              type="button"
              onClick={() => openFolder(null)}
              className="font-medium hover:text-[#1E293B] focus-visible:outline-none focus-visible:underline"
            >
              My Files
            </button>
            {breadcrumbs.map((crumb) => (
              <React.Fragment key={crumb.id}>
                <ChevronRight className="h-3.5 w-3.5 text-[#94A3B8]" />
                <button
                  type="button"
                  onClick={() => openFolder(crumb.id)}
                  className="font-medium hover:text-[#1E293B] focus-visible:outline-none focus-visible:underline"
                >
                  {crumb.name}
                </button>
              </React.Fragment>
            ))}
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setCreateFolderOpen(true)}>
            <FolderPlus className="h-4 w-4" />
            New folder
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = "";
              handleUploadFiles(files);
            }}
          />
          <Button size="sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
            <Upload className="h-4 w-4" />
            {uploading ? "Uploading..." : "Upload files"}
          </Button>
        </div>
      </div>

      {/* Drag & drop overlay banner */}
      {dragActive && (
        <div className="rounded-[14px] border-2 border-dashed border-[#6366F1] bg-[#EEF2FF]/70 px-6 py-8 text-center text-sm font-medium text-[#4F46E5]">
          Drop files here to upload to {breadcrumbs.at(-1)?.name ?? "My Files"} (max 10 MB per file)
        </div>
      )}

      {/* Controls bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between rounded-[12px] border border-[#E2E8F0] bg-white p-3">
        <div className="flex flex-1 flex-wrap items-center gap-2">
          <Input
            type="search"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter current folder..."
            aria-label="Filter files in current folder"
            className="h-8 w-full sm:w-56 text-xs"
          />

          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="h-8 w-[130px] text-xs" aria-label="Filter by file type">
              <SelectValue placeholder="All types" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All types</SelectItem>
              <SelectItem value="document">Documents</SelectItem>
              <SelectItem value="pdf">PDFs</SelectItem>
              <SelectItem value="image">Images</SelectItem>
              <SelectItem value="text">Text &amp; Markdown</SelectItem>
              <SelectItem value="spreadsheet">Spreadsheets</SelectItem>
              <SelectItem value="presentation">Presentations</SelectItem>
            </SelectContent>
          </Select>

          <Select value={sortBy} onValueChange={(v) => setSortBy(v as SortKey)}>
            <SelectTrigger className="h-8 w-[130px] text-xs" aria-label="Sort files by">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="updated_at">Last modified</SelectItem>
              <SelectItem value="name">Name</SelectItem>
              <SelectItem value="size_bytes">File size</SelectItem>
            </SelectContent>
          </Select>

          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={() => setSortAsc((prev) => !prev)}
            aria-label={sortAsc ? "Sort descending" : "Sort ascending"}
            title={sortAsc ? "Ascending" : "Descending"}
          >
            <ArrowDownUp className="h-3.5 w-3.5" />
          </Button>
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2">
          {selectedIds.size > 0 && (
            <div className="flex items-center gap-1.5 mr-2">
              <span className="text-xs font-medium text-[#4F46E5]">{selectedIds.size} selected</span>
              <Button variant="outline" size="sm" onClick={handleBulkDownload} disabled={bulkBusy}>
                <Download className="h-3.5 w-3.5" />
                Download
              </Button>
              <Button variant="danger-outline" size="sm" onClick={() => setBulkTrashOpen(true)} disabled={bulkBusy}>
                <Trash2 className="h-3.5 w-3.5" />
                Trash
              </Button>
            </div>
          )}

          <div className="inline-flex rounded-[8px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("list")}
              aria-label="List view"
              className={`rounded-[6px] p-1.5 transition-colors ${
                viewMode === "list" ? "bg-white text-[#1E293B] shadow-2xs" : "text-[#64748B]"
              }`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              aria-label="Grid view"
              className={`rounded-[6px] p-1.5 transition-colors ${
                viewMode === "grid" ? "bg-white text-[#1E293B] shadow-2xs" : "text-[#64748B]"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Loading State */}
      {isLoading ? (
        <div className="space-y-2 rounded-[14px] border border-[#E2E8F0] bg-white p-4">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-full" />
        </div>
      ) : filteredFolders.length === 0 && filteredFiles.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title={filterText || typeFilter !== "all" ? "No matching files" : "This folder is empty"}
          description={
            filterText || typeFilter !== "all"
              ? "Try adjusting your search or file type filter."
              : "Upload files (up to 10 MB) or create a folder to get started."
          }
          action={
            !filterText && typeFilter === "all" ? (
              <Button size="sm" onClick={() => fileInputRef.current?.click()}>
                <Upload className="h-4 w-4" />
                Upload files
              </Button>
            ) : undefined
          }
        />
      ) : viewMode === "list" ? (
        <div className="overflow-x-auto rounded-[14px] border border-[#E2E8F0] bg-white">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-xs font-medium text-[#64748B]">
                <th className="w-10 px-4 py-3">
                  <input
                    type="checkbox"
                    aria-label="Select all files"
                    checked={filteredFiles.length > 0 && selectedIds.size === filteredFiles.length}
                    onChange={toggleSelectAll}
                    className="h-4 w-4 rounded border-[#CBD5E1] accent-[#6366F1]"
                  />
                </th>
                <th className="px-3 py-3">Name</th>
                <th className="px-3 py-3">Owner</th>
                <th className="px-3 py-3">Last modified</th>
                <th className="px-3 py-3">File size</th>
                <th className="px-3 py-3">Access</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#F1F5F9]">
              {filteredFolders.map((folder) => (
                <tr key={folder.id} className="group hover:bg-[#F8FAFC] transition-colors">
                  <td className="px-4 py-3" />
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={() => openFolder(folder.id)}
                      className="flex items-center gap-2.5 font-medium text-[#1E293B] hover:text-[#4F46E5] text-left"
                    >
                      <Folder className="h-4 w-4 text-[#6366F1] shrink-0" />
                      <span className="truncate max-w-[260px]">{folder.name}</span>
                    </button>
                  </td>
                  <td className="px-3 py-3 text-xs text-[#64748B]">You</td>
                  <td className="px-3 py-3 text-xs text-[#64748B]">{formatRelativeDate(folder.updated_at)}</td>
                  <td className="px-3 py-3 text-xs text-[#64748B]">—</td>
                  <td className="px-3 py-3">
                    <Badge variant="neutral">Personal</Badge>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon-sm" aria-label={`Actions for folder ${folder.name}`}>
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openFolder(folder.id)}>
                          <FolderOpen className="h-4 w-4 text-[#64748B]" />
                          Open folder
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => setRenamingFolder(folder)}>
                          <Pencil className="h-4 w-4 text-[#64748B]" />
                          Rename
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className="text-[#DC2626] focus:text-[#DC2626]"
                          onClick={async () => {
                            await deleteFolder(folder.id);
                            toast.success("Folder removed");
                            await refreshFiles();
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                          Delete folder
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </td>
                </tr>
              ))}

              {filteredFiles.map((file) => (
                <tr key={file.id} className="group hover:bg-[#F8FAFC] transition-colors">
                  <td className="px-4 py-3">
                    <input
                      type="checkbox"
                      aria-label={`Select ${file.name}`}
                      checked={selectedIds.has(file.id)}
                      onChange={() => toggleSelect(file.id)}
                      className="h-4 w-4 rounded border-[#CBD5E1] accent-[#6366F1]"
                    />
                  </td>
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <FileIcon mimeType={file.mime_type} filename={file.name} />
                      <button
                        type="button"
                        onClick={() => navigate(`/files/${file.id}/preview`)}
                        className="truncate max-w-[260px] font-medium text-[#1E293B] hover:text-[#4F46E5] text-left"
                      >
                        {file.name}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          if (!user) return;
                          await toggleStar(user.id, file.id, Boolean(file.is_starred));
                          await refreshFiles();
                        }}
                        aria-label={file.is_starred ? `Unstar ${file.name}` : `Star ${file.name}`}
                        className="text-[#94A3B8] hover:text-[#D97706] transition-colors"
                      >
                        <Star
                          className={`h-3.5 w-3.5 ${
                            file.is_starred ? "fill-[#D97706] text-[#D97706]" : ""
                          }`}
                        />
                      </button>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-xs text-[#64748B]">You</td>
                  <td className="px-3 py-3 text-xs text-[#64748B]">{formatRelativeDate(file.updated_at)}</td>
                  <td className="px-3 py-3 text-xs text-[#64748B]">{formatBytes(file.size_bytes)}</td>
                  <td className="px-3 py-3">
                    {file.has_active_link ? (
                      <Badge variant="accent">
                        <Globe className="h-3 w-3" />
                        Public link
                      </Badge>
                    ) : (file.permission_count ?? 0) > 0 ? (
                      <Badge variant="success">
                        <Users className="h-3 w-3" />
                        Shared ({file.permission_count})
                      </Badge>
                    ) : (
                      <Badge variant="neutral">Private</Badge>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setSharingFile(file)}
                        aria-label={`Share ${file.name}`}
                        title="Share"
                      >
                        <Share2 className="h-4 w-4" />
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button variant="ghost" size="icon-sm" aria-label={`More actions for ${file.name}`}>
                            <MoreHorizontal className="h-4 w-4" />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => navigate(`/files/${file.id}/preview`)}>
                            <Eye className="h-4 w-4 text-[#64748B]" />
                            Preview
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => downloadFile(file.id, file.name)}>
                            <Download className="h-4 w-4 text-[#64748B]" />
                            Download
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setSharingFile(file)}>
                            <Share2 className="h-4 w-4 text-[#64748B]" />
                            Share &amp; permissions
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setRenamingFile(file)}>
                            <Pencil className="h-4 w-4 text-[#64748B]" />
                            Rename
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setMovingFile(file)}>
                            <FolderInput className="h-4 w-4 text-[#64748B]" />
                            Move to folder
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setDetailsFile(file)}>
                            <Info className="h-4 w-4 text-[#64748B]" />
                            Details
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-[#DC2626] focus:text-[#DC2626]"
                            onClick={() => setTrashingFile(file)}
                          >
                            <Trash2 className="h-4 w-4" />
                            Move to trash
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {filteredFolders.map((folder) => (
            <div
              key={folder.id}
              className="flex items-center justify-between rounded-[12px] border border-[#E2E8F0] bg-white p-3.5 hover:border-[#C7D2FE] transition-colors"
            >
              <button
                type="button"
                onClick={() => openFolder(folder.id)}
                className="flex items-center gap-2.5 min-w-0 text-left flex-1"
              >
                <Folder className="h-5 w-5 text-[#6366F1] shrink-0" />
                <span className="truncate text-sm font-medium text-[#1E293B]">{folder.name}</span>
              </button>
              <Button
                variant="ghost"
                size="icon-sm"
                onClick={() => setRenamingFolder(folder)}
                aria-label={`Rename ${folder.name}`}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}

          {filteredFiles.map((file) => (
            <div
              key={file.id}
              className="flex flex-col justify-between rounded-[12px] border border-[#E2E8F0] bg-white p-4 hover:border-[#C7D2FE] transition-colors"
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => navigate(`/files/${file.id}/preview`)}
                  className="flex items-center gap-2.5 min-w-0 text-left"
                >
                  <FileIcon mimeType={file.mime_type} filename={file.name} className="h-5 w-5" />
                  <span className="truncate text-sm font-medium text-[#1E293B]">{file.name}</span>
                </button>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => setSharingFile(file)}
                  aria-label={`Share ${file.name}`}
                >
                  <Share2 className="h-3.5 w-3.5" />
                </Button>
              </div>
              <div className="mt-4 flex items-center justify-between text-xs text-[#64748B]">
                <span>{formatBytes(file.size_bytes)}</span>
                <span>{formatRelativeDate(file.updated_at)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Dialogs */}
      <NameDialog
        open={createFolderOpen}
        onOpenChange={setCreateFolderOpen}
        title="New folder"
        description="Create a personal folder to organize your files."
        placeholder="Folder name"
        confirmLabel="Create folder"
        mode="folder"
        onSubmit={async (name) => {
          if (!user) return;
          await createFolder(user.id, name, currentFolderId);
          toast.success("Folder created");
          await refreshFiles();
        }}
      />

      <NameDialog
        open={Boolean(renamingFile)}
        onOpenChange={(open) => !open && setRenamingFile(null)}
        title="Rename file"
        initialValue={renamingFile?.name ?? ""}
        confirmLabel="Rename"
        mode="file"
        onSubmit={async (name) => {
          if (!renamingFile) return;
          await renameFile(renamingFile.id, name);
          toast.success("File renamed");
          await refreshFiles();
        }}
      />

      <NameDialog
        open={Boolean(renamingFolder)}
        onOpenChange={(open) => !open && setRenamingFolder(null)}
        title="Rename folder"
        initialValue={renamingFolder?.name ?? ""}
        confirmLabel="Rename"
        mode="folder"
        onSubmit={async (name) => {
          if (!renamingFolder) return;
          await renameFolder(renamingFolder.id, name);
          toast.success("Folder renamed");
          await refreshFiles();
        }}
      />

      <MoveFileDialog
        open={Boolean(movingFile)}
        onOpenChange={(open) => !open && setMovingFile(null)}
        file={movingFile}
        folders={allFolders}
        onMove={async (targetFolderId) => {
          if (!movingFile) return;
          await moveFile(movingFile.id, targetFolderId);
          toast.success("File moved");
          await refreshFiles();
        }}
      />

      <FileDetailsDialog
        open={Boolean(detailsFile)}
        onOpenChange={(open) => !open && setDetailsFile(null)}
        file={detailsFile}
      />

      <ShareModal
        fileId={sharingFile?.id ?? null}
        fileName={sharingFile?.name ?? ""}
        open={Boolean(sharingFile)}
        onOpenChange={(open) => !open && setSharingFile(null)}
      />

      <ConfirmDialog
        open={Boolean(trashingFile)}
        onOpenChange={(open) => !open && setTrashingFile(null)}
        title="Move file to trash?"
        description={`"${trashingFile?.name}" will be moved to Trash. Any active public links and recipient access will be blocked immediately.`}
        confirmLabel="Move to trash"
        destructive
        onConfirm={async () => {
          if (!trashingFile) return;
          await trashFile(trashingFile.id);
          setTrashingFile(null);
          toast.success("Moved to trash");
          await refreshFiles();
        }}
      />

      <ConfirmDialog
        open={bulkTrashOpen}
        onOpenChange={setBulkTrashOpen}
        title={`Move ${selectedIds.size} files to trash?`}
        description="Selected files will be moved to Trash and will no longer be accessible to recipients or public links."
        confirmLabel="Move to trash"
        destructive
        loading={bulkBusy}
        onConfirm={handleBulkTrash}
      />
    </div>
  );
}
