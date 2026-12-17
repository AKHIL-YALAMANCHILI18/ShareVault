import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  Copy,
  Globe,
  Link2,
  Lock,
  RefreshCw,
  Trash2,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { APP_URL } from "@/lib/constants";
import { formatDateTime } from "@/lib/utils";
import { shareRecipientSchema } from "@/schemas/files";
import {
  createPublicLink,
  disablePublicLink,
  getSharingState,
  grantAccess,
  revokeAccess,
  updateRecipientRole,
} from "@/services/sharingService";
import type { ShareRole } from "@/types/database";

interface ShareModalProps {
  fileId: string | null;
  fileName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const EXPIRY_OPTIONS = [
  { value: "never", label: "No expiration" },
  { value: "24h", label: "24 hours" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
];

function computeExpiryIso(option: string): string | null {
  const now = Date.now();
  if (option === "24h") return new Date(now + 24 * 60 * 60 * 1000).toISOString();
  if (option === "7d") return new Date(now + 7 * 24 * 60 * 60 * 1000).toISOString();
  if (option === "30d") return new Date(now + 30 * 24 * 60 * 60 * 1000).toISOString();
  return null;
}

export function ShareModal({ fileId, fileName, open, onOpenChange }: ShareModalProps) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("viewer");
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [expiryOption, setExpiryOption] = useState("7d");
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [linkBusy, setLinkBusy] = useState(false);

  const { data, isLoading, error } = useQuery({
    queryKey: ["sharing-state", fileId],
    queryFn: () => getSharingState(fileId!),
    enabled: Boolean(open && fileId),
  });

  const invalidateAll = async () => {
    await queryClient.invalidateQueries({ queryKey: ["sharing-state", fileId] });
    await queryClient.invalidateQueries({ queryKey: ["shared-by-me"] });
    await queryClient.invalidateQueries({ queryKey: ["my-files"] });
    await queryClient.invalidateQueries({ queryKey: ["activity-logs"] });
  };

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fileId) return;
    setFormError(null);

    const parsed = shareRecipientSchema.safeParse({ email, role });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Invalid input");
      return;
    }

    setSubmitting(true);
    try {
      await grantAccess(fileId, parsed.data.email, parsed.data.role);
      toast.success(`Granted ${parsed.data.role} access to ${parsed.data.email}`);
      setEmail("");
      await invalidateAll();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to grant access");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (recipientId: string, nextRole: ShareRole) => {
    if (!fileId) return;
    try {
      await updateRecipientRole(fileId, recipientId, nextRole);
      toast.success(`Updated role to ${nextRole}`);
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update role");
    }
  };

  const handleRevoke = async (recipientId: string, label: string) => {
    if (!fileId) return;
    try {
      await revokeAccess(fileId, recipientId);
      toast.success(`Revoked access for ${label}`);
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to revoke access");
    }
  };

  const handleCreateOrRotateLink = async () => {
    if (!fileId) return;
    setLinkBusy(true);
    try {
      const expiresAt = computeExpiryIso(expiryOption);
      const { rawToken } = await createPublicLink(fileId, expiresAt);
      const url = `${APP_URL}/share#token=${rawToken}`;
      setGeneratedUrl(url);
      setCopied(false);
      toast.success("Public link created");
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create public link");
    } finally {
      setLinkBusy(false);
    }
  };

  const handleDisableLink = async () => {
    if (!fileId) return;
    setLinkBusy(true);
    try {
      await disablePublicLink(fileId);
      setGeneratedUrl(null);
      toast.success("Public link revoked");
      await invalidateAll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to revoke public link");
    } finally {
      setLinkBusy(false);
    }
  };

  const handleCopy = async () => {
    if (!generatedUrl) return;
    try {
      await navigator.clipboard.writeText(generatedUrl);
      setCopied(true);
      toast.success("Link copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Unable to copy link");
    }
  };

  const hasActiveLink = Boolean(data?.activeLink);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setGeneratedUrl(null);
          setFormError(null);
          setEmail("");
        }
        onOpenChange(next);
      }}
    >
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle className="truncate">Share &ldquo;{fileName}&rdquo;</DialogTitle>
          <DialogDescription>
            Grant revocable access to registered users or manage a public link.
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <div className="space-y-3 py-2">
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-24 w-full" />
          </div>
        ) : error ? (
          <div className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#DC2626]">
            {error instanceof Error ? error.message : "Unable to load sharing settings."}
          </div>
        ) : (
          <div className="space-y-6">
            {/* A. Recipient sharing */}
            <form onSubmit={handleGrant} className="space-y-2.5">
              <label htmlFor="share-email" className="block text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                Add people
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  id="share-email"
                  type="email"
                  placeholder="Enter exact registered email..."
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="flex-1"
                />
                <div className="flex gap-2">
                  <Select value={role} onValueChange={(v) => setRole(v as ShareRole)}>
                    <SelectTrigger className="w-[115px]" aria-label="Permission role">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="viewer">Viewer</SelectItem>
                      <SelectItem value="editor">Editor</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button type="submit" disabled={submitting} className="shrink-0">
                    <UserPlus className="h-4 w-4" />
                    {submitting ? "Sharing..." : "Share"}
                  </Button>
                </div>
              </div>
              {formError && <p className="text-xs text-[#DC2626]">{formError}</p>}
            </form>

            {/* B. People with access */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                People with access
              </h3>
              <div className="divide-y divide-[#F1F5F9] rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC]/50">
                {data?.owner && (
                  <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar src={data.owner.avatar_url} name={data.owner.display_name} size="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#1E293B]">
                          {data.owner.display_name} (you)
                        </p>
                        <p className="truncate text-xs text-[#64748B]">{data.owner.email}</p>
                      </div>
                    </div>
                    <Badge variant="accent">Owner</Badge>
                  </div>
                )}

                {data?.permissions.map((perm) => (
                  <div
                    key={perm.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white first:rounded-t-[12px] last:rounded-b-[12px]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar
                        src={perm.recipient.avatar_url}
                        name={perm.recipient.display_name || perm.recipient.email}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#1E293B]">
                          {perm.recipient.display_name}
                        </p>
                        <p className="truncate text-xs text-[#64748B]">{perm.recipient.email}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Select
                        value={perm.role}
                        onValueChange={(v) => handleRoleChange(perm.recipient_id, v as ShareRole)}
                      >
                        <SelectTrigger className="h-8 w-[100px] text-xs" aria-label={`Role for ${perm.recipient.email}`}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="viewer">Viewer</SelectItem>
                          <SelectItem value="editor">Editor</SelectItem>
                        </SelectContent>
                      </Select>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => handleRevoke(perm.recipient_id, perm.recipient.email)}
                        aria-label={`Revoke access for ${perm.recipient.email}`}
                        className="text-[#64748B] hover:text-[#DC2626]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* C & D. General access & Public link management */}
            <div className="space-y-3 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-white border border-[#E2E8F0] text-[#4F46E5]">
                    {hasActiveLink ? <Globe className="h-4 w-4" /> : <Lock className="h-4 w-4 text-[#64748B]" />}
                  </div>
                  <div>
                    <p className="text-sm font-medium text-[#1E293B]">
                      {hasActiveLink ? "Anyone with the link" : "Restricted"}
                    </p>
                    <p className="text-xs text-[#64748B]">
                      {hasActiveLink
                        ? data?.activeLink?.expires_at
                          ? `Active link expires ${formatDateTime(data.activeLink.expires_at)}`
                          : "Active link with no expiration"
                        : "Only people explicitly added above can open this file."}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Select value={expiryOption} onValueChange={setExpiryOption}>
                  <SelectTrigger className="h-8 w-[145px] text-xs bg-white" aria-label="Link expiration">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {EXPIRY_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleCreateOrRotateLink}
                  disabled={linkBusy}
                >
                  {hasActiveLink ? (
                    <>
                      <RefreshCw className="h-3.5 w-3.5" />
                      Replace link
                    </>
                  ) : (
                    <>
                      <Link2 className="h-3.5 w-3.5" />
                      Create public link
                    </>
                  )}
                </Button>

                {hasActiveLink && (
                  <Button
                    type="button"
                    size="sm"
                    variant="danger-outline"
                    onClick={handleDisableLink}
                    disabled={linkBusy}
                  >
                    Revoke link
                  </Button>
                )}
              </div>

              {generatedUrl && (
                <div className="mt-2 space-y-1.5 rounded-[10px] border border-[#C7D2FE] bg-[#EEF2FF]/70 p-2.5">
                  <p className="text-[11px] font-medium text-[#4F46E5]">
                    Copy this link now — for security, ShareVault stores only a hash and cannot display the raw token again.
                  </p>
                  <div className="flex items-center gap-2">
                    <Input
                      readOnly
                      value={generatedUrl}
                      aria-label="Generated public sharing link"
                      className="h-8 bg-white font-mono text-xs"
                    />
                    <Button type="button" size="sm" onClick={handleCopy}>
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? "Copied" : "Copy"}
                    </Button>
                  </div>
                </div>
              )}

              <p className="text-[11px] text-[#64748B]">
                Note: Revoking access blocks all future requests immediately, but cannot erase copies already downloaded.
              </p>
            </div>
          </div>
        )}

        <DialogFooter className="sm:justify-between">
          {generatedUrl ? (
            <Button type="button" variant="outline" onClick={handleCopy}>
              <Copy className="h-4 w-4" />
              Copy link
            </Button>
          ) : (
            <span />
          )}
          <Button type="button" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
