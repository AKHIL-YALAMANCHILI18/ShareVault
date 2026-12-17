import React, { useState } from "react";
import { Folder } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatBytes, formatDateTime } from "@/lib/utils";
import { folderNameSchema, renameFileSchema } from "@/schemas/files";
import type { FileWithMeta, FolderRecord } from "@/types/database";

interface NameDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  initialValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  mode: "folder" | "file";
  onSubmit: (name: string) => Promise<void>;
}

export function NameDialog({
  open,
  onOpenChange,
  title,
  description,
  initialValue = "",
  placeholder = "Enter name",
  confirmLabel = "Save",
  mode,
  onSubmit,
}: NameDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {open && (
          <NameDialogForm
            key={initialValue}
            title={title}
            initialValue={initialValue}
            placeholder={placeholder}
            confirmLabel={confirmLabel}
            mode={mode}
            onClose={() => onOpenChange(false)}
            onSubmit={onSubmit}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function NameDialogForm({
  title,
  initialValue,
  placeholder,
  confirmLabel,
  mode,
  onClose,
  onSubmit,
}: {
  title: string;
  initialValue: string;
  placeholder: string;
  confirmLabel: string;
  mode: "folder" | "file";
  onClose: () => void;
  onSubmit: (name: string) => Promise<void>;
}) {
  const [name, setName] = useState(initialValue);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const schema = mode === "folder" ? folderNameSchema : renameFileSchema;
    const parsed = schema.safeParse({ name });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid name");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await onSubmit(parsed.data.name);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Operation failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-1.5">
        <Input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={placeholder}
          aria-label={title}
        />
        {error && <p className="text-xs text-[#DC2626]">{error}</p>}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving}>
          {saving ? "Saving..." : confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}

interface MoveFileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  file: FileWithMeta | null;
  folders: FolderRecord[];
  onMove: (targetFolderId: string | null) => Promise<void>;
}

export function MoveFileDialog({
  open,
  onOpenChange,
  file,
  folders,
  onMove,
}: MoveFileDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Move &ldquo;{file?.name}&rdquo;</DialogTitle>
          <DialogDescription>Select a personal destination folder.</DialogDescription>
        </DialogHeader>
        {open && file && (
          <MoveFileBody
            key={file.id}
            initialFolderId={file.folder_id}
            folders={folders}
            onClose={() => onOpenChange(false)}
            onMove={onMove}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function MoveFileBody({
  initialFolderId,
  folders,
  onClose,
  onMove,
}: {
  initialFolderId: string | null;
  folders: FolderRecord[];
  onClose: () => void;
  onMove: (targetFolderId: string | null) => Promise<void>;
}) {
  const [selectedFolderId, setSelectedFolderId] = useState<string | null>(initialFolderId);
  const [moving, setMoving] = useState(false);

  const handleConfirm = async () => {
    setMoving(true);
    try {
      await onMove(selectedFolderId);
      onClose();
    } finally {
      setMoving(false);
    }
  };

  return (
    <>
      <div className="max-h-64 space-y-1 overflow-y-auto rounded-[12px] border border-[#E2E8F0] p-2">
        <button
          type="button"
          onClick={() => setSelectedFolderId(null)}
          className={`flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-sm transition-colors ${
            selectedFolderId === null
              ? "bg-[#EEF2FF] font-medium text-[#4F46E5]"
              : "text-[#1E293B] hover:bg-[#F1F5F9]"
          }`}
        >
          <Folder className="h-4 w-4 shrink-0" />
          <span>My Files (Root)</span>
        </button>
        {folders.map((folder) => (
          <button
            key={folder.id}
            type="button"
            onClick={() => setSelectedFolderId(folder.id)}
            className={`flex w-full items-center gap-2.5 rounded-[8px] px-3 py-2 text-left text-sm transition-colors ${
              selectedFolderId === folder.id
                ? "bg-[#EEF2FF] font-medium text-[#4F46E5]"
                : "text-[#1E293B] hover:bg-[#F1F5F9]"
            }`}
          >
            <Folder className="h-4 w-4 shrink-0" />
            <span className="truncate">{folder.name}</span>
          </button>
        ))}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={moving}>
          Cancel
        </Button>
        <Button type="button" onClick={handleConfirm} disabled={moving}>
          {moving ? "Moving..." : "Move here"}
        </Button>
      </DialogFooter>
    </>
  );
}

interface FileDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  file: FileWithMeta | null;
}

export function FileDetailsDialog({ open, onOpenChange, file }: FileDetailsDialogProps) {
  if (!file) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>File details</DialogTitle>
          <DialogDescription className="truncate">{file.name}</DialogDescription>
        </DialogHeader>
        <dl className="divide-y divide-[#F1F5F9] text-sm">
          <div className="flex justify-between py-2.5">
            <dt className="text-[#64748B]">Type</dt>
            <dd className="font-medium text-[#1E293B]">{file.mime_type}</dd>
          </div>
          <div className="flex justify-between py-2.5">
            <dt className="text-[#64748B]">Size</dt>
            <dd className="font-medium text-[#1E293B]">{formatBytes(file.size_bytes)}</dd>
          </div>
          <div className="flex justify-between py-2.5">
            <dt className="text-[#64748B]">Your role</dt>
            <dd className="font-medium capitalize text-[#1E293B]">{file.role}</dd>
          </div>
          <div className="flex justify-between py-2.5">
            <dt className="text-[#64748B]">Created</dt>
            <dd className="text-[#1E293B]">{formatDateTime(file.created_at)}</dd>
          </div>
          <div className="flex justify-between py-2.5">
            <dt className="text-[#64748B]">Last modified</dt>
            <dd className="text-[#1E293B]">{formatDateTime(file.updated_at)}</dd>
          </div>
        </dl>
        <DialogFooter>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
