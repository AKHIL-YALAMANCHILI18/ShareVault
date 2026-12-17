import React, { useEffect, useRef, useState } from "react";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  ChevronRight,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { SidebarContent } from "@/components/layout/SidebarContent";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { MAX_FILE_SIZE_BYTES } from "@/lib/constants";
import { formatRelativeDate } from "@/lib/utils";
import {
  fetchNotifications,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/services/activityService";
import { fetchStorageUsed, uploadFile } from "@/services/filesService";

const ROUTE_TITLES: Record<string, string> = {
  "/": "Home",
  "/files": "My Files",
  "/shared-with-me": "Shared with Me",
  "/shared-by-me": "Shared by Me",
  "/recent": "Recent",
  "/starred": "Starred",
  "/trash": "Trash",
  "/activity": "Activity",
  "/settings": "Settings",
  "/search": "Search",
};

export function AppShell() {
  const { user, profile, signOut } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: storageUsed = 0 } = useQuery({
    queryKey: ["storage-used", user?.id],
    queryFn: () => fetchStorageUsed(user!.id),
    enabled: Boolean(user?.id),
  });

  const { data: notifications = [] } = useQuery({
    queryKey: ["notifications", user?.id],
    queryFn: () => fetchNotifications(user!.id),
    enabled: Boolean(user?.id),
    refetchInterval: 30000,
  });

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  // Debounced global search navigation when user types in top search bar
  useEffect(() => {
    const trimmed = searchValue.trim();
    if (!trimmed) return;
    const timer = setTimeout(() => {
      navigate(`/search?q=${encodeURIComponent(trimmed)}`);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchValue, navigate]);

  // Close mobile drawer on Escape
  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [mobileOpen]);

  const handleGlobalUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (selected.length === 0) return;

    setUploading(true);
    let successCount = 0;
    for (const file of selected) {
      if (file.size > MAX_FILE_SIZE_BYTES) {
        toast.error(`"${file.name}" exceeds the 10 MB limit.`);
        continue;
      }
      try {
        await uploadFile(file);
        successCount += 1;
      } catch (err) {
        toast.error(err instanceof Error ? err.message : `Failed to upload ${file.name}`);
      }
    }
    setUploading(false);

    if (successCount > 0) {
      toast.success(`Uploaded ${successCount} file${successCount > 1 ? "s" : ""}`);
      await queryClient.invalidateQueries({ queryKey: ["my-files"] });
      await queryClient.invalidateQueries({ queryKey: ["storage-used"] });
      await queryClient.invalidateQueries({ queryKey: ["activity-logs"] });
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate("/auth/sign-in", { replace: true });
  };

  const basePath = "/" + (location.pathname.split("/")[1] || "");
  const pageTitle = ROUTE_TITLES[basePath] ?? "ShareVault";

  return (
    <div className="flex min-h-screen bg-[#F8FAFC] text-[#1E293B]">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:shrink-0 border-r border-[#E2E8F0] bg-white transition-all duration-200 ${
          collapsed ? "lg:w-[72px]" : "lg:w-64"
        }`}
      >
        <SidebarContent
          collapsed={collapsed}
          profile={profile}
          storageUsed={storageUsed}
          onSignOut={handleSignOut}
        />
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <div
            className="fixed inset-0 bg-[#0F172A]/30 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-72 max-w-[85vw] bg-white shadow-xl border-r border-[#E2E8F0]">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-3 top-4 rounded-[8px] p-1.5 text-[#64748B] hover:bg-[#F1F5F9]"
            >
              <X className="h-4 w-4" />
            </button>
            <SidebarContent
              profile={profile}
              storageUsed={storageUsed}
              onSignOut={handleSignOut}
              onNavigate={() => setMobileOpen(false)}
            />
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Navigation */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-[#E2E8F0] bg-white/95 px-4 sm:px-6 backdrop-blur-xs">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-[8px] p-2 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#1E293B] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden lg:inline-flex rounded-[8px] p-1.5 text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#1E293B]"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>

            <nav aria-label="Breadcrumb" className="hidden sm:flex items-center gap-1.5 text-sm">
              <Link to="/" className="text-[#64748B] hover:text-[#1E293B]">
                ShareVault
              </Link>
              <ChevronRight className="h-3.5 w-3.5 text-[#94A3B8]" />
              <span className="font-medium text-[#1E293B] truncate">{pageTitle}</span>
            </nav>
          </div>

          <div className="flex items-center gap-2.5 flex-1 justify-end max-w-2xl">
            {/* Global Search */}
            <div className="relative flex-1 max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#94A3B8]" />
              <input
                type="search"
                value={searchValue}
                onChange={(e) => setSearchValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && searchValue.trim()) {
                    navigate(`/search?q=${encodeURIComponent(searchValue.trim())}`);
                  }
                }}
                placeholder="Search accessible files..."
                aria-label="Global file search"
                className="h-9 w-full rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] pl-9 pr-3 text-sm text-[#1E293B] placeholder:text-[#94A3B8] transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#6366F1]"
              />
            </div>

            {/* Global Upload */}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={handleGlobalUpload}
            />
            <Button
              type="button"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="shrink-0"
            >
              <Upload className="h-4 w-4" />
              <span className="hidden sm:inline">{uploading ? "Uploading..." : "Upload"}</span>
            </Button>

            {/* Notifications */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
                  className="relative rounded-[10px] border border-[#E2E8F0] bg-white p-2 text-[#64748B] transition-colors hover:bg-[#F1F5F9] hover:text-[#1E293B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
                >
                  <Bell className="h-4 w-4" />
                  {unreadCount > 0 && (
                    <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#6366F1]" />
                  )}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80 p-0">
                <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3.5 py-2.5">
                  <span className="text-xs font-semibold text-[#1E293B]">Notifications</span>
                  {unreadCount > 0 && user && (
                    <button
                      type="button"
                      onClick={async () => {
                        await markAllNotificationsRead(user.id);
                        await queryClient.invalidateQueries({ queryKey: ["notifications"] });
                      }}
                      className="text-xs font-medium text-[#6366F1] hover:text-[#4F46E5]"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-[#F1F5F9]">
                  {notifications.length === 0 ? (
                    <p className="px-4 py-6 text-center text-xs text-[#64748B]">
                      No notifications yet.
                    </p>
                  ) : (
                    notifications.slice(0, 10).map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={async () => {
                          if (!n.is_read) {
                            await markNotificationRead(n.id);
                            await queryClient.invalidateQueries({ queryKey: ["notifications"] });
                          }
                        }}
                        className={`w-full px-3.5 py-2.5 text-left transition-colors hover:bg-[#F8FAFC] ${
                          !n.is_read ? "bg-[#EEF2FF]/40" : ""
                        }`}
                      >
                        <p className="text-xs text-[#1E293B]">{n.message}</p>
                        <p className="mt-1 text-[11px] text-[#64748B]">
                          {formatRelativeDate(n.created_at)}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>

            {/* User Account Menu */}
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Account menu"
                  className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1]"
                >
                  <Avatar
                    src={profile?.avatar_url}
                    name={profile?.display_name || profile?.email || "User"}
                    size="sm"
                  />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <div className="px-2.5 py-2">
                  <p className="truncate text-sm font-medium text-[#1E293B]">
                    {profile?.display_name || "User"}
                  </p>
                  <p className="truncate text-xs text-[#64748B]">{profile?.email}</p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => navigate("/settings")}>
                  <Settings className="h-4 w-4 text-[#64748B]" />
                  Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleSignOut} className="text-[#DC2626] focus:text-[#DC2626]">
                  Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {/* Main Page Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
