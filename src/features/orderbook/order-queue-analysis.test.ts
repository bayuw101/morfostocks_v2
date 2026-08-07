import { describe, expect, it } from "vitest";
import { analyzeOrderQueue } from "@/features/orderbook/order-queue-analysis";

const NOW = Date.parse("2026-07-14T07:00:00.000Z");

describe("analyzeOrderQueue", () => {
  it("reports sampled queue proxies without participant or spoofing claims", () => {
    const ordinaryOrders = Array.from({ length: 10 }, (_, index) => ({
      queue: index + 1,
      lot: 1_000,
      open: 1_000,
      brokerCode: `B${index}`,
      orderTime: index === 0 ? null : "2026-07-14T06:50:00.000Z",
      status: "OPEN",
    }));
    const { grouped, analysis } = analyzeOrderQueue(
      [
        {
          queue: 80,
          lot: 100_000,
          open: 100_000,
          brokerCode: "A",
          orderTime: "2026-07-14T06:59:30.000Z",
          status: "OPEN",
        },
        ...ordinaryOrders,
      ],
      220,
      NOW,
    );

    expect(grouped.some((order) => order.isDisplayAnomaly)).toBe(true);
    expect(grouped.some((order) => order.isLargeOrder)).toBe(true);
    expect(analysis).toMatchObject({
      totalLot: 110_000,
      totalValue: 2_420_000_000,
      largeOrderCount: 1,
      displayAnomalyCount: 1,
    });
    expect(analysis.largeQueueShare).toBeGreaterThan(0);
    expect(analysis.displayAnomalyScore).toBeGreaterThan(0);
    expect(analysis.agedDisplayedLotShare).toBeGreaterThan(0);
  });

  it("keeps missing order time unavailable instead of fabricating age", () => {
    const { grouped, analysis } = analyzeOrderQueue(
      [
        {
          queue: 1,
          lot: 1_000,
          open: 1_000,
          brokerCode: "UNKNOWN",
          orderTime: null,
          status: "OPEN",
        },
      ],
      218,
      NOW,
    );

    expect(grouped[0].orderTime).toBeNull();
    expect(analysis.agedDisplayedLotShare).toBe(0);
  });
});
