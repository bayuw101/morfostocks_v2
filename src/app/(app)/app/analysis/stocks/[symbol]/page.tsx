import { redirect } from "next/navigation";
import { getStockAnalysisRoute } from "@/config/routes";

export const dynamic = "force-dynamic";

type StockDetailPageProps = {
  params: Promise<{ symbol: string }>;
};

export default async function StockDetailPage({ params }: StockDetailPageProps) {
  const { symbol } = await params;
  redirect(getStockAnalysisRoute(symbol));
}
