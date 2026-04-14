import {
  BarChart3,
  CalendarRange,
  CheckCircle2,
  Gauge,
  Layers3,
  LineChart,
  ShieldCheck,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { env } from "@/config/env";

export const siteConfig = {
  name: env.NEXT_PUBLIC_APP_NAME,
  description:
    "Fondasi rewrite Morfostocks yang lebih disiplin, modular, dan siap tumbuh untuk brokerflow, ownership, collectors, dan analytics.",
};

export type SiteCard = {
  title: string;
  description: string;
  icon: LucideIcon;
};

export const rewritePillars: SiteCard[] = [
  {
    title: "Design System Terkonsolidasi",
    description:
      "Shared primitives, layout patterns, dan tokens disatukan sejak awal agar tidak lahir komponen kembar saat fitur bertambah.",
    icon: Layers3,
  },
  {
    title: "Domain-Ready Workspace",
    description:
      "Route, shell, dan file boundary disiapkan untuk brokerflow, collectors, ownership, dan analysis tanpa refactor besar di tengah jalan.",
    icon: Workflow,
  },
  {
    title: "Operational Clarity",
    description:
      "Halaman kerja difokuskan pada scanability, bukan dekorasi berlebihan. Semua elemen harus membantu keputusan riset lebih cepat.",
    icon: Gauge,
  },
];

export const foundationTracks: SiteCard[] = [
  {
    title: "UI System",
    description: "Sidebar, topbar, mobile nav, panels, badges, buttons, metric cards.",
    icon: CheckCircle2,
  },
  {
    title: "Execution Workspace",
    description: "Overview, workspace blueprint, dan collector runway untuk tahap awal rewrite.",
    icon: BarChart3,
  },
  {
    title: "Governance",
    description: "ADR, boundary docs, dan aturan anti-duplicate component sebagai guardrail coding.",
    icon: ShieldCheck,
  },
];

export const milestoneCards: SiteCard[] = [
  {
    title: "Collector contracts",
    description: "Pisahkan ingestion dari UI supaya update data tidak lagi mengganggu experience aplikasi.",
    icon: CalendarRange,
  },
  {
    title: "Brokerflow modules",
    description: "Bangun service boundary untuk agregasi brokerflow sebelum menyentuh visual analytics berat.",
    icon: LineChart,
  },
  {
    title: "Research collaboration",
    description: "Siapkan workspace yang mendukung tim riset, bukan hanya dashboard sekali lihat.",
    icon: Users,
  },
];

export const overviewMetrics = [
  {
    label: "Foundation status",
    value: "Ready",
    detail: "Shell, tokens, shared UI, dan route structure sudah dipaku.",
  },
  {
    label: "Design language",
    value: "Aligned",
    detail: "Tetap satu keluarga dengan Morfostocks lama, lebih rapi dan lebih dewasa.",
  },
  {
    label: "Duplicate tolerance",
    value: "Zero",
    detail: "Semua pola baru harus masuk ke primitive atau module yang jelas.",
  },
];
