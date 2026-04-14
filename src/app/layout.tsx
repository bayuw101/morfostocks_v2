import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@/app/globals.css";
import { AppProviders } from "@/components/providers/app-providers";
import { siteConfig } from "@/config/site";
import { env } from "@/config/env";

const themeScript = `
(() => {
  try {
    const storedTheme = window.localStorage.getItem("morfostocks-theme");
    const storedLightPalette = window.localStorage.getItem("morfostocks-light-palette");
    const storedDarkPalette = window.localStorage.getItem("morfostocks-dark-palette");
    const systemPrefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = storedTheme === "light" || storedTheme === "dark"
      ? storedTheme
      : systemPrefersDark
        ? "dark"
        : "light";
    const lightPalette = storedLightPalette === "legacy" ? "legacy" : "modern";
    const darkPalette = storedDarkPalette === "legacy" ? "legacy" : "modern";

    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.lightPalette = lightPalette;
    document.documentElement.dataset.darkPalette = darkPalette;
    document.documentElement.style.colorScheme = theme;
  } catch {}
})();
`;

export const metadata: Metadata = {
  metadataBase: new URL(env.NEXT_PUBLIC_APP_URL),
  title: {
    default: siteConfig.name,
    template: `%s | ${siteConfig.name}`,
  },
  description: siteConfig.description,
  icons: {
    icon: "/favicon.svg",
  },
};

type RootLayoutProps = {
  children: ReactNode;
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body data-app-shell="morfostocks-v2">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
