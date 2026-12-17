import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Link } from "react-router-dom";
import { CheckCircle2, Loader2 } from "lucide-react";
import { AuthLayout } from "@/components/authentication/AuthLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { APP_URL } from "@/lib/constants";
import { supabase } from "@/lib/supabase";
import { forgotPasswordSchema, type ForgotPasswordInput } from "@/schemas/auth";

export function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
  });

  const onSubmit = async (values: ForgotPasswordInput) => {
    setServerError(null);
    const { error } = await supabase.auth.resetPasswordForEmail(values.email, {
      redirectTo: `${APP_URL}/auth/reset-password`,
    });

    if (error) {
      setServerError(error.message || "Unable to send reset email.");
      return;
    }

    setSent(true);
  };

  return (
    <AuthLayout
      title="Reset password"
      subtitle="We will send you a link to set a new password."
      footer={
        <Link to="/auth/sign-in" className="font-medium text-[#6366F1] hover:text-[#4F46E5]">
          Back to Sign in
        </Link>
      }
    >
      {sent ? (
        <div className="space-y-4 text-center">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#ECFDF5] text-[#059669]">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <p className="text-sm text-[#475569]">
            If an account exists for that email, a password reset link has been sent.
          </p>
        </div>
      ) : (
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          {serverError && (
            <div
              role="alert"
              className="rounded-[10px] border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-xs text-[#DC2626]"
            >
              {serverError}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="forgot-email" className="block text-sm font-medium text-[#1E293B]">
              Email
            </label>
            <Input
              id="forgot-email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              aria-invalid={Boolean(errors.email)}
              {...register("email")}
            />
            {errors.email && <p className="text-xs text-[#DC2626]">{errors.email.message}</p>}
          </div>

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {isSubmitting ? "Sending link..." : "Send reset link"}
          </Button>
        </form>
      )}
    </AuthLayout>
  );
}
