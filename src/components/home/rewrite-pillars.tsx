import { rewritePillars } from "@/config/site";
import { Panel } from "@/components/ui/panel";
import { SectionHeading } from "@/components/ui/section-heading";

export function RewritePillars() {
  return (
    <section className="space-y-6">
      <SectionHeading
        eyebrow="Foundation"
        title="Pilar yang mengarahkan rewrite v2"
        description="Bagian ini bukan copy dari app lama. Ini adalah aturan main baru supaya visual dan codebase bisa berkembang tanpa chaos."
      />

      <div className="grid gap-4 lg:grid-cols-3">
        {rewritePillars.map((pillar) => {
          const Icon = pillar.icon;

          return (
            <Panel key={pillar.title} className="group p-5 transition-transform duration-200 hover:-translate-y-1">
              <div className="space-y-4">
                <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[color:var(--brand-soft)] text-[color:var(--brand-strong)]">
                  <Icon className="h-5 w-5" />
                </div>
                <div className="space-y-2">
                  <h3 className="font-display text-xl font-semibold tracking-tight text-[color:var(--foreground)]">
                    {pillar.title}
                  </h3>
                  <p className="text-sm leading-6 text-[color:var(--muted-foreground)]">
                    {pillar.description}
                  </p>
                </div>
              </div>
            </Panel>
          );
        })}
      </div>
    </section>
  );
}
