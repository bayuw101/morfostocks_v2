import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { appRoutes } from "@/config/routes";
import { cn } from "@/lib/cn";

export default function NotFound() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="max-w-md rounded-[32px] border border-[color:var(--border)] bg-[color:var(--surface)] p-8 text-center shadow-[0_26px_50px_rgba(18,34,57,0.08)]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[color:var(--muted-foreground)]">
          Not found
        </p>
        <h1 className="font-display mt-3 text-3xl font-semibold tracking-tight text-[color:var(--foreground)]">
          Halaman yang kamu cari belum ada di runway v2.
        </h1>
        <p className="mt-3 text-sm leading-6 text-[color:var(--muted-foreground)]">
          Balik ke foundation dulu, lalu kita lanjutkan implementasi domain berikutnya dengan rapi.
        </p>
        <Link
          href={appRoutes.landing}
          className={cn(buttonVariants({ variant: "primary" }), "mt-6")}
        >
          Kembali ke foundation
        </Link>
      </div>
    </main>
  );
}
