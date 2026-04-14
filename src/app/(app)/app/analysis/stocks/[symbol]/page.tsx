import { notFound } from "next/navigation";
import { StockDetailWorkspace } from "@/features/stock-detail/components/stock-detail-workspace";
import { getStockDetailSnapshot } from "@/features/stock-detail/get-stock-detail-snapshot";

export const dynamic = "force-dynamic";

type StockDetailPageProps = {
  params: Promise<{ symbol: string }>;
};

export default async function StockDetailPage({ params }: StockDetailPageProps) {
  const { symbol } = await params;
  const snapshot = await getStockDetailSnapshot(symbol);

  if (!snapshot) {
    notFound();
  }

  return <StockDetailWorkspace initialData={snapshot} />;
}
