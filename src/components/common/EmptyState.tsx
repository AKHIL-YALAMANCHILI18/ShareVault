import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center rounded-[14px] border border-dashed border-[#E2E8F0] bg-white px-6 py-14 text-center",
        className
      )}
    >
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-[12px] bg-[#F1F5F9] text-[#64748B]">
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="text-sm font-semibold text-[#1E293B]">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-[#64748B]">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
