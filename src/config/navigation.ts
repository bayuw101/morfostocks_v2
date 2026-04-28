import type { LucideIcon } from "lucide-react";
import {
  Activity,
  BarChart3,
  BookOpen,
  CandlestickChart,
  Database,
  Sigma,
  Target,
  Users,
} from "lucide-react";
import { appRoutes } from "@/config/routes";

export type NavigationItem = {
  href: string;
  label: string;
  description: string;
  icon: LucideIcon;
};

export const primaryNavigation: NavigationItem[] = [
  {
    href: appRoutes.collectors,
    label: "Collectors",
    description: "Collector and ingestion control room",
    icon: Database,
  },
  {
    href: appRoutes.brokerflow,
    label: "Brokerflow",
    description: "Brokerflow analysis workspace",
    icon: BarChart3,
  },
  {
    href: appRoutes.fundamental,
    label: "Fundamental",
    description: "Explainable fundamental screening workspace",
    icon: Sigma,
  },
  {
    href: appRoutes.bandarSponsorship,
    label: "Bandar Intel",
    description: "Tier broker sponsorship intelligence workspace",
    icon: Target,
  },
  {
    href: appRoutes.netPressure,
    label: "Net Pressure",
    description: "Realtime trade pressure monitor",
    icon: Activity,
  },
  {
    href: appRoutes.orderbook,
    label: "Orderbook",
    description: "Realtime multi-symbol orderbook monitor",
    icon: BookOpen,
  },
  {
    href: appRoutes.shareholders,
    label: "Ownership",
    description: "Latest >1% holder analysis workspace",
    icon: Users,
  },
  {
    href: appRoutes.stockAnalysisBase,
    label: "Technical Analysis",
    description: "Technical screener and per-symbol analysis workspace",
    icon: CandlestickChart,
  },
];
