import { HeroSection } from "@/components/home/hero-section";
import { RewritePillars } from "@/components/home/rewrite-pillars";
import { FoundationGrid } from "@/components/home/foundation-grid";

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-7xl flex-col gap-8 px-4 py-4 md:px-6 md:py-6 lg:px-8">
      <HeroSection />
      <RewritePillars />
      <FoundationGrid />
    </main>
  );
}
