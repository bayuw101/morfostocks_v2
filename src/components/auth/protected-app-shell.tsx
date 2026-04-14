"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { LogoLockup } from "@/components/ui/logo-lockup";
import { useStockbitAuth } from "@/components/providers/stockbit-auth-provider";
import { appRoutes } from "@/config/routes";

type ProtectedAppShellProps = {
  children: ReactNode;
};

export function ProtectedAppShell({ children }: ProtectedAppShellProps) {
  const router = useRouter();
  const { ready, isAuthenticated } = useStockbitAuth();

  useEffect(() => {
    if (ready && !isAuthenticated) {
      router.replace(appRoutes.login);
    }
  }, [isAuthenticated, ready, router]);

  if (!ready || !isAuthenticated) {
    return (
      <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-(--shell) px-6 py-12">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(55,88,141,0.16),transparent_34%),radial-gradient(circle_at_bottom,rgba(255,255,255,0.06),transparent_28%)]" />
        <div className="relative flex w-full max-w-sm flex-col items-center text-center">
          <LogoLockup className="justify-center" />

          <div className="mt-10 flex items-center gap-2.5" aria-hidden="true">
            <span className="h-2 w-2 animate-pulse rounded-full bg-white/80 [animation-delay:-0.3s]" />
            <span className="h-2 w-2 animate-pulse rounded-full bg-white/55 [animation-delay:-0.15s]" />
            <span className="h-2 w-2 animate-pulse rounded-full bg-white/35" />
          </div>

          <p className="mt-6 text-base font-semibold tracking-tight text-white sm:text-lg">
            {ready ? "Mengarahkan ke login" : "Memulihkan sesi Stockbit"}
          </p>

          <div className="mt-5 h-px w-full max-w-55 overflow-hidden bg-white/10">
            <div className="h-full w-full animate-pulse bg-[linear-gradient(90deg,transparent,rgba(255,255,255,0.92),transparent)]" />
          </div>
        </div>
      </main>
    );
  }

  return <AppShell>{children}</AppShell>;
}
