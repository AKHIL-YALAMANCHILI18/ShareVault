import { Shield } from "lucide-react";
import { cn } from "@/lib/utils";

interface LogoProps {
  collapsed?: boolean;
  className?: string;
}

export function Logo({ collapsed = false, className }: LogoProps) {
  return (
    <div className={cn("inline-flex items-center gap-2.5 select-none", className)}>
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#6366F1] text-white shadow-xs">
        <Shield className="h-4 w-4 stroke-[2.2]" />
      </div>
      {!collapsed && (
        <span className="text-[15px] font-semibold tracking-tight text-[#1E293B]">
          ShareVault
        </span>
      )}
    </div>
  );
}
