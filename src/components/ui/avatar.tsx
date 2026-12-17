import { cn, getInitials } from "@/lib/utils";

interface AvatarProps {
  src?: string | null;
  name: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function Avatar({ src, name, size = "md", className }: AvatarProps) {
  const sizeClass =
    size === "sm" ? "h-7 w-7 text-[11px]" : size === "lg" ? "h-11 w-11 text-sm" : "h-8 w-8 text-xs";

  if (src) {
    return (
      <img
        src={src}
        alt={name}
        className={cn("rounded-full object-cover border border-[#E2E8F0] shrink-0", sizeClass, className)}
      />
    );
  }

  return (
    <span
      aria-label={name}
      className={cn(
        "inline-flex items-center justify-center rounded-full bg-[#EEF2FF] text-[#4F46E5] font-medium border border-[#C7D2FE]/60 shrink-0 select-none",
        sizeClass,
        className
      )}
    >
      {getInitials(name)}
    </span>
  );
}
