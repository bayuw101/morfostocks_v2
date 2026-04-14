export default function Loading() {
  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="flex flex-col items-center gap-4 text-center">
        <div className="h-12 w-12 rounded-full border-2 border-[color:var(--brand-soft)] border-t-[color:var(--brand)] animate-spin" />
        <div className="space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[color:var(--muted-foreground)]">
            Morfostocks V2
          </p>
          <p className="text-sm text-[color:var(--foreground)]">
            Menyiapkan workspace...
          </p>
        </div>
      </div>
    </main>
  );
}
