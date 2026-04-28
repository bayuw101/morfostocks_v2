import { notFound } from "next/navigation";
import { StockDetailWorkspace } from "@/features/stock-detail/components/stock-detail-workspace";
import { getStockDetailSnapshot } from "@/features/stock-detail/get-stock-detail-snapshot";

export const dynamic = "force-dynamic";

type TechnicalAnalysisDetailPageProps = {
  params: Promise<{ symbol: string }>;
};

export default async function TechnicalAnalysisDetailPage({
  params,
}: TechnicalAnalysisDetailPageProps) {
  const { symbol } = await params;
  const snapshot = await getStockDetailSnapshot(symbol);

  if (!snapshot) {
    notFound();
  }

  return <StockDetailWorkspace initialData={snapshot} />;
}
