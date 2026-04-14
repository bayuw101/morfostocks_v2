"use client";

import { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";

type ErrorPageProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

export default function ErrorPage({ error, reset }: ErrorPageProps) {
  useEffect(() => {
    console.error("Unhandled app error:", error);
  }, [error]);

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10">
      <Panel className="w-full max-w-xl p-8 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-3xl bg-[color:var(--brand-soft)] text-[color:var(--brand-strong)]">
          <AlertTriangle className="h-6 w-6" />
        </div>
        <h1 className="font-display mt-5 text-3xl font-semibold tracking-tight text-[color:var(--foreground)]">
          Terjadi gangguan di workspace v2.
        </h1>
        <p className="mt-3 text-sm leading-6 text-[color:var(--muted-foreground)]">
          Fondasi ini sudah punya error boundary supaya kegagalan route tidak langsung menjatuhkan seluruh experience. Kita bisa retry dari sini.
        </p>
        <div className="mt-6 flex justify-center">
          <Button onClick={reset}>
            Coba lagi
            <RotateCcw className="h-4 w-4" />
          </Button>
        </div>
      </Panel>
    </main>
  );
}
