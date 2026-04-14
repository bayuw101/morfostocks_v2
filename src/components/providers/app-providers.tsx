"use client";

import type { ReactNode } from "react";
import { StockbitAuthProvider } from "@/components/providers/stockbit-auth-provider";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { ToastProvider } from "@/components/providers/toast-provider";

type AppProvidersProps = {
  children: ReactNode;
};

export function AppProviders({ children }: AppProvidersProps) {
  return (
    <ThemeProvider>
      <ToastProvider>
        <StockbitAuthProvider>{children}</StockbitAuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
