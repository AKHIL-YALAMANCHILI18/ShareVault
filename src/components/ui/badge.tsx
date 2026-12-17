import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-[8px] border px-2 py-0.5 text-xs font-medium transition-colors",
  {
    variants: {
      variant: {
        neutral: "border-[#E2E8F0] bg-[#F1F5F9] text-[#475569]",
        accent: "border-[#C7D2FE] bg-[#EEF2FF] text-[#4F46E5]",
        success: "border-[#A7F3D0] bg-[#ECFDF5] text-[#059669]",
        warning: "border-[#FDE68A] bg-[#FFFBEB] text-[#D97706]",
        danger: "border-[#FECACA] bg-[#FEF2F2] text-[#DC2626]",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
