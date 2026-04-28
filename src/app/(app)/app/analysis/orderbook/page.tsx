import { Suspense } from "react";
import { OrderbookWorkspace } from "@/features/orderbook/components/orderbook-workspace";

export const dynamic = "force-dynamic";

export default function OrderbookPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-[color:var(--muted-foreground)]">Loading Orderbook...</div>}>
      <OrderbookWorkspace />
    </Suspense>
  );
}
