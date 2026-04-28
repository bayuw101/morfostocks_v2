import { redirect } from "next/navigation";
import { appRoutes } from "@/config/routes";

export const dynamic = "force-dynamic";

export default function StockAnalysisPage() {
  redirect(appRoutes.technicalAnalysisBase);
}
