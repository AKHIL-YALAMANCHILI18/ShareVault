import { NavLink } from "react-router-dom";
import {
  Activity,
  Clock,
  FolderOpen,
  Home,
  LogOut,
  Settings,
  Share2,
  Star,
  Trash2,
  Users,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Logo } from "@/components/common/Logo";
import { DEFAULT_STORAGE_QUOTA_BYTES } from "@/lib/constants";
import { cn, formatBytes } from "@/lib/utils";
import type { Profile } from "@/types/database";

const NAV_ITEMS = [
  { to: "/", label: "Home", icon: Home, end: true },
  { to: "/files", label: "My Files", icon: FolderOpen },
  { to: "/shared-with-me", label: "Shared with Me", icon: Users },
  { to: "/shared-by-me", label: "Shared by Me", icon: Share2 },
  { to: "/recent", label: "Recent", icon: Clock },
  { to: "/starred", label: "Starred", icon: Star },
  { to: "/trash", label: "Trash", icon: Trash2 },
  { to: "/activity", label: "Activity", icon: Activity },
  { to: "/settings", label: "Settings", icon: Settings },
];

interface SidebarContentProps {
  collapsed?: boolean;
  profile: Profile | null;
  storageUsed: number;
  onSignOut: () => void;
  onNavigate?: () => void;
}

export function SidebarContent({
  collapsed = false,
  profile,
  storageUsed,
  onSignOut,
  onNavigate,
}: SidebarContentProps) {
  const quota = profile?.storage_quota_bytes ?? DEFAULT_STORAGE_QUOTA_BYTES;
  const pct = Math.min(100, Math.round((storageUsed / quota) * 100));

  return (
    <div className="flex h-full flex-col bg-white">
      <div className={cn("flex h-16 items-center border-b border-[#E2E8F0] px-4", collapsed && "justify-center px-2")}>
        <NavLink to="/" onClick={onNavigate} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] rounded-[10px]">
          <Logo collapsed={collapsed} />
        </NavLink>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              title={collapsed ? item.label : undefined}
              className={({ isActive }) =>
                cn(
                  "flex items-center gap-3 rounded-[10px] px-3 py-2 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]",
                  isActive
                    ? "bg-[#EEF2FF] text-[#4F46E5]"
                    : "text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#1E293B]",
                  collapsed && "justify-center px-2"
                )
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      <div className="border-t border-[#E2E8F0] p-3 space-y-3">
        {!collapsed && (
          <div className="rounded-[10px] bg-[#F8FAFC] border border-[#E2E8F0] p-3">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#1E293B]">Storage</span>
              <span className="text-[#64748B]">{pct}%</span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
              <div
                className={cn(
                  "h-full rounded-full transition-all duration-200",
                  pct >= 90 ? "bg-[#DC2626]" : pct >= 75 ? "bg-[#D97706]" : "bg-[#6366F1]"
                )}
                style={{ width: `${pct}%` }}
              />
            </div>
            <p className="mt-1.5 text-[11px] text-[#64748B]">
              {formatBytes(storageUsed)} of {formatBytes(quota)} used
            </p>
          </div>
        )}

        <div className={cn("flex items-center gap-2.5", collapsed && "flex-col")}>
          <Avatar
            src={profile?.avatar_url}
            name={profile?.display_name || profile?.email || "User"}
            size="sm"
          />
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium text-[#1E293B]">
                {profile?.display_name || "Account"}
              </p>
              <p className="truncate text-[11px] text-[#64748B]">{profile?.email}</p>
            </div>
          )}
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            aria-label="Sign out"
            className="rounded-[8px] p-1.5 text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#DC2626] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
