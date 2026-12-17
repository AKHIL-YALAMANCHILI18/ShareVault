import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Logo } from "@/components/common/Logo";
import { isSupabaseConfigured } from "@/lib/supabase";

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8FAFC] px-4 py-12">
      <div className="mb-8 flex flex-col items-center text-center">
        <Link to="/" className="mb-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6366F1] rounded-[10px]">
          <Logo />
        </Link>
        <p className="text-xs font-medium tracking-wide text-[#64748B]">
          Your files. Your access. Your control.
        </p>
      </div>

      {!isSupabaseConfigured && (
        <div
          role="alert"
          className="mb-6 w-full max-w-[420px] rounded-[12px] border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-xs text-[#92400E]"
        >
          <p className="font-semibold">Supabase environment variables not configured</p>
          <p className="mt-1">
            Copy <code className="font-mono">.env.example</code> to <code className="font-mono">.env</code> and set{" "}
            <code className="font-mono">VITE_SUPABASE_URL</code> and{" "}
            <code className="font-mono">VITE_SUPABASE_PUBLISHABLE_KEY</code> to enable authentication and storage.
          </p>
        </div>
      )}

      <div className="w-full max-w-[420px] rounded-[14px] border border-[#E2E8F0] bg-white p-7 shadow-xs">
        <div className="mb-6">
          <h1 className="text-xl font-semibold tracking-tight text-[#1E293B]">{title}</h1>
          <p className="mt-1 text-sm text-[#64748B]">{subtitle}</p>
        </div>

        {children}

        {footer && <div className="mt-6 border-t border-[#E2E8F0] pt-5 text-center text-sm text-[#64748B]">{footer}</div>}
      </div>
    </div>
  );
}
