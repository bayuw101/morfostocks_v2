import Link from "next/link";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { appRoutes } from "@/config/routes";
import { cn } from "@/lib/cn";

export function HeroSection() {
  return (
    <section className="relative overflow-hidden rounded-[36px] bg-[linear-gradient(135deg,#1a2236_0%,#243a5a_48%,#355988_100%)] px-6 py-8 text-white shadow-[0_30px_80px_rgba(13,22,38,0.32)] md:px-10 md:py-12">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(255,255,255,0.18),transparent_28%),radial-gradient(circle_at_bottom_right,rgba(208,223,244,0.14),transparent_22%)]" />
      <div className="absolute -bottom-24 right-[-40px] h-56 w-56 rounded-full border border-white/8 bg-white/6 blur-2xl" />
      <div className="absolute -top-24 left-[-40px] h-52 w-52 rounded-full border border-white/8 bg-white/8 blur-2xl" />

      <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1.15fr)_360px] lg:items-center">
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="shell">Rewrite foundation</Badge>
            <Badge variant="shell">UI aligned with Morfostocks</Badge>
          </div>

          <div className="space-y-4">
            <h1 className="font-display max-w-3xl text-4xl font-semibold tracking-tight text-white md:text-5xl">
              Morfostocks V2 dimulai dengan fondasi yang rapi, tenang, dan siap tumbuh.
            </h1>
            <p className="max-w-2xl text-sm leading-7 text-white/72 md:text-base">
              Arah v2 tetap membawa identitas Morfostocks yang sekarang: shell navy, workspace yang bersih, dan fokus riset yang kuat. Bedanya, kali ini semua dibangun di atas boundary yang jelas agar rewrite tidak berakhir jadi tumpukan patch.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              href={appRoutes.collectors}
              className={cn(
                buttonVariants({ variant: "primary", size: "lg" }),
                "bg-white text-[#1a2236] hover:bg-[#edf3fb]",
              )}
            >
              Open collectors
              <ArrowUpRight className="h-4 w-4" />
            </Link>
            <Link
              href={appRoutes.login}
              className={cn(
                buttonVariants({ variant: "ghost", size: "lg" }),
                "border border-white/14 bg-white/6 text-white hover:bg-white/10",
              )}
            >
              Sign in
            </Link>
          </div>
        </div>

        <Panel tone="shell" className="relative overflow-hidden p-5">
          <div className="absolute inset-x-0 top-0 h-px bg-white/12" />
          <div className="space-y-5">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white/10">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-white">Foundation checklist</p>
                <p className="text-xs text-white/58">No duplicate components, no neon, no template look.</p>
              </div>
            </div>

            <div className="space-y-3">
              {[
                "Shared layout shell untuk desktop dan mobile",
                "Design tokens navy-blue yang konsisten dengan app lama",
                "Docs dan architecture guardrails dari hari pertama",
              ].map((item) => (
                <div
                  key={item}
                  className="rounded-2xl border border-white/10 bg-white/6 px-4 py-3 text-sm text-white/78"
                >
                  {item}
                </div>
              ))}
            </div>
          </div>
        </Panel>
      </div>
    </section>
  );
}
