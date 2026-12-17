import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/contexts/AuthContext";
import { APP_URL, DEFAULT_STORAGE_QUOTA_BYTES } from "@/lib/constants";
import { supabase } from "@/lib/supabase";
import { formatBytes } from "@/lib/utils";
import { profileSettingsSchema, type ProfileSettingsInput } from "@/schemas/files";
import { fetchStorageUsed } from "@/services/filesService";

export function SettingsPage() {
  const { user, profile, refreshProfile } = useAuth();
  const [sendingReset, setSendingReset] = useState(false);

  const { data: storageUsed = 0 } = useQuery({
    queryKey: ["storage-used", user?.id],
    queryFn: () => fetchStorageUsed(user!.id),
    enabled: Boolean(user?.id),
  });

  const {
    register,
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<ProfileSettingsInput>({
    resolver: zodResolver(profileSettingsSchema),
    defaultValues: {
      display_name: profile?.display_name ?? "",
      avatar_url: profile?.avatar_url ?? "",
      default_view: profile?.default_view ?? "list",
      notify_on_share: profile?.notify_on_share ?? true,
      notify_on_permission_change: profile?.notify_on_permission_change ?? true,
    },
  });

  useEffect(() => {
    if (profile) {
      reset({
        display_name: profile.display_name,
        avatar_url: profile.avatar_url ?? "",
        default_view: profile.default_view,
        notify_on_share: profile.notify_on_share,
        notify_on_permission_change: profile.notify_on_permission_change,
      });
    }
  }, [profile, reset]);

  const onSubmit = async (values: ProfileSettingsInput) => {
    if (!user) return;
    const { error } = await supabase
      .from("profiles")
      .update({
        display_name: values.display_name,
        avatar_url: values.avatar_url || null,
        default_view: values.default_view,
        notify_on_share: values.notify_on_share,
        notify_on_permission_change: values.notify_on_permission_change,
      })
      .eq("id", user.id);

    if (error) {
      toast.error(error.message || "Failed to save settings");
      return;
    }

    await refreshProfile();
    toast.success("Settings saved");
  };

  const handlePasswordReset = async () => {
    if (!profile?.email) return;
    setSendingReset(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(profile.email, {
        redirectTo: `${APP_URL}/auth/reset-password`,
      });
      if (error) throw error;
      toast.success(`Password reset email sent to ${profile.email}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send reset email");
    } finally {
      setSendingReset(false);
    }
  };

  const quota = profile?.storage_quota_bytes ?? DEFAULT_STORAGE_QUOTA_BYTES;
  const pct = Math.min(100, Math.round((storageUsed / quota) * 100));

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-[#1E293B]">Settings</h1>
        <p className="mt-1 text-sm text-[#64748B]">
          Manage your profile, file preferences, notifications, and storage.
        </p>
      </div>

      <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
        {/* Profile */}
        <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 space-y-4">
          <div className="flex items-center gap-3">
            <Avatar
              src={profile?.avatar_url}
              name={profile?.display_name || profile?.email || "User"}
              size="lg"
            />
            <div>
              <h2 className="text-sm font-semibold text-[#1E293B]">Profile</h2>
              <p className="text-xs text-[#64748B]">{profile?.email}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="settings-name" className="block text-sm font-medium text-[#1E293B]">
                Display name
              </label>
              <Input id="settings-name" {...register("display_name")} />
              {errors.display_name && (
                <p className="text-xs text-[#DC2626]">{errors.display_name.message}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="settings-avatar" className="block text-sm font-medium text-[#1E293B]">
                Avatar URL
              </label>
              <Input id="settings-avatar" placeholder="https://..." {...register("avatar_url")} />
              {errors.avatar_url && (
                <p className="text-xs text-[#DC2626]">{errors.avatar_url.message}</p>
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-[#F1F5F9] flex items-center justify-between">
            <div>
              <p className="text-sm font-medium text-[#1E293B]">Password</p>
              <p className="text-xs text-[#64748B]">Send a password reset link to your email.</p>
            </div>
            <Button type="button" variant="outline" size="sm" onClick={handlePasswordReset} disabled={sendingReset}>
              {sendingReset ? "Sending..." : "Reset password"}
            </Button>
          </div>
        </section>

        {/* Preferences */}
        <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 space-y-4">
          <h2 className="text-sm font-semibold text-[#1E293B]">Preferences</h2>

          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm font-medium text-[#1E293B]">Default file view</p>
              <p className="text-xs text-[#64748B]">Choose list or grid layout for My Files.</p>
            </div>
            <Controller
              control={control}
              name="default_view"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger className="w-28" aria-label="Default file view">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="list">List</SelectItem>
                    <SelectItem value="grid">Grid</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#F1F5F9]">
            <div>
              <p className="text-sm font-medium text-[#1E293B]">Share notifications</p>
              <p className="text-xs text-[#64748B]">Notify me when someone shares a file with me.</p>
            </div>
            <Controller
              control={control}
              name="notify_on_share"
              render={({ field }) => (
                <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Share notifications" />
              )}
            />
          </div>

          <div className="flex items-center justify-between gap-4 pt-3 border-t border-[#F1F5F9]">
            <div>
              <p className="text-sm font-medium text-[#1E293B]">Permission change notifications</p>
              <p className="text-xs text-[#64748B]">Notify me when my role changes or access is revoked.</p>
            </div>
            <Controller
              control={control}
              name="notify_on_permission_change"
              render={({ field }) => (
                <Switch
                  checked={field.value}
                  onCheckedChange={field.onChange}
                  aria-label="Permission change notifications"
                />
              )}
            />
          </div>
        </section>

        {/* Storage */}
        <section className="rounded-[14px] border border-[#E2E8F0] bg-white p-6 space-y-3">
          <h2 className="text-sm font-semibold text-[#1E293B]">Storage</h2>
          <div className="flex items-baseline justify-between">
            <span className="text-sm text-[#475569]">
              {formatBytes(storageUsed)} used of {formatBytes(quota)}
            </span>
            <span className="text-xs font-medium text-[#64748B]">{pct}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-[#F1F5F9]">
            <div className="h-full rounded-full bg-[#6366F1]" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-xs text-[#64748B]">
            Includes all active and trashed file versions you own. Maximum upload size is 10 MB per file.
          </p>
        </section>

        <div className="flex justify-end">
          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {isSubmitting ? "Saving..." : "Save changes"}
          </Button>
        </div>
      </form>
    </div>
  );
}
