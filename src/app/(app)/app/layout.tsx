import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ProtectedAppShell } from "@/components/auth/protected-app-shell";

type AppLayoutProps = {
  children: ReactNode;
};

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default function AppLayout({ children }: AppLayoutProps) {
  return <ProtectedAppShell>{children}</ProtectedAppShell>;
}
