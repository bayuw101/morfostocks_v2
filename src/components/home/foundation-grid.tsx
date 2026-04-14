import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { foundationTracks, milestoneCards } from "@/config/site";
import { Panel } from "@/components/ui/panel";
import { SectionHeading } from "@/components/ui/section-heading";
import { appRoutes } from "@/config/routes";

export function FoundationGrid() {
  return (
    <section className="grid gap-6 xl:grid-cols-[1.15fr_0.85fr]">
      <Panel className="p-6">
        <SectionHeading
          eyebrow="Runway"
          title="Apa yang sudah siap untuk diteruskan"
          description="Fondasi v2 ini sengaja dibuat operasional. Bukan scaffold kosong, tapi workspace yang bisa langsung dipakai sebagai base implementasi."
        />

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {foundationTracks.map((track) => {
            const Icon = track.icon;

            return (
              <div
                key={track.title}
                className="rounded-[24px] border border-[color:var(--border)] bg-[color:var(--surface-subtle)] p-4"
              >
                <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[color:var(--surface)] text-[color:var(--brand-strong)] shadow-sm">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-display text-lg font-semibold tracking-tight text-[color:var(--foreground)]">
                  {track.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[color:var(--muted-foreground)]">
                  {track.description}
                </p>
              </div>
            );
          })}
        </div>
      </Panel>

      <Panel className="p-6">
        <SectionHeading
          eyebrow="Next tracks"
          title="Track setelah UI foundation"
          description="Begitu shell dan design system stabil, kita bisa masuk ke rewrite domain tanpa bongkar tampilan lagi."
        />

        <div className="mt-6 space-y-4">
          {milestoneCards.map((item) => {
            const Icon = item.icon;

            return (
              <div
                key={item.title}
                className="flex items-start gap-4 rounded-[24px] border border-[color:var(--border)] bg-[color:var(--surface)] p-4"
              >
                <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[color:var(--brand-soft)] text-[color:var(--brand-strong)]">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-lg font-semibold tracking-tight text-[color:var(--foreground)]">
                    {item.title}
                  </h3>
                  <p className="text-sm leading-6 text-[color:var(--muted-foreground)]">
                    {item.description}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <Link
          href={appRoutes.collectors}
          className="mt-6 inline-flex items-center gap-2 text-sm font-semibold text-[color:var(--brand-strong)] transition-colors hover:text-[color:var(--brand)]"
        >
          Lanjut ke collector runway
          <ArrowUpRight className="h-4 w-4" />
        </Link>
      </Panel>
    </section>
  );
}
