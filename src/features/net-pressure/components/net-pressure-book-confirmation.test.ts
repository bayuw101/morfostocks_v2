import { describe, expect, it } from "vitest";
import { deriveBookConfirmation, type FocusBookSnapshot } from "./net-pressure-book-confirmation";
import type { NetPressureOpportunity } from "./net-pressure-intelligence";

const NOW = 1_000_000;

function opportunity(overrides: Partial<NetPressureOpportunity> = {}): NetPressureOpportunity {
  return {
    symbol: "BRMS",
    score: 70,
    bias: "BULLISH",
    confidence: "HIGH",
    agreement: 3,
    lastPrice: 590,
    changePct: 1,
    netValue: 1_000_000_000,
    whaleNetValue: 600_000_000,
    signal: null,
    reasons: [],
    windows: [],
    ...overrides,
  };
}

function side(price: number, shares: number, receivedAt = NOW - 100) {
  return {
    levels: [
      { price, orders: 10, volume: shares },
      { price: price - 1, orders: 8, volume: shares },
      { price: price - 2, orders: 6, volume: shares },
    ],
    receivedAt,
    aggregateConsistent: true,
  };
}

function book(overrides: Partial<FocusBookSnapshot> = {}): FocusBookSnapshot {
  return {
    symbol: "BRMS",
    bid: side(590, 1_000_000),
    offer: side(595, 300_000),
    previousBid: side(585, 900_000, NOW - 500),
    previousOffer: side(595, 600_000, NOW - 500),
    updateCount: 4,
    ...overrides,
  };
}

describe("deriveBookConfirmation", () => {
  it("marks aligned weakening opposing depth as supportive", () => {
    const result = deriveBookConfirmation(opportunity(), book(), NOW);
    expect(result.state).toBe("SUPPORTIVE");
    expect(result.metrics.opposingDepthChangePct).toBe(-50);
  });

  it("marks restored opposing depth without price confirmation as absorbing", () => {
    const result = deriveBookConfirmation(
      opportunity(),
      book({
        bid: side(590, 500_000),
        offer: side(595, 900_000),
        previousBid: side(590, 500_000, NOW - 500),
        previousOffer: side(595, 300_000, NOW - 500),
      }),
      NOW,
    );
    expect(result.state).toBe("ABSORBING");
  });

  it("applies supportive rules symmetrically to sell pressure", () => {
    const result = deriveBookConfirmation(
      opportunity({ bias: "BEARISH", netValue: -1_000_000_000 }),
      book({
        bid: side(585, 200_000),
        offer: side(590, 1_000_000),
        previousBid: side(590, 500_000, NOW - 500),
        previousOffer: side(590, 900_000, NOW - 500),
      }),
      NOW,
    );
    expect(result.state).toBe("SUPPORTIVE");
  });

  it("rejects stale and aggregate-mismatched snapshots", () => {
    expect(deriveBookConfirmation(opportunity(), book({
      bid: side(590, 1_000_000, NOW - 10_000),
    }), NOW).state).toBe("STALE");

    expect(deriveBookConfirmation(opportunity(), book({
      offer: { ...side(595, 300_000), aggregateConsistent: false },
    }), NOW).state).toBe("MIXED");
  });

  it("does not divide by zero on empty depth", () => {
    const result = deriveBookConfirmation(opportunity(), book({
      offer: { levels: [], receivedAt: NOW, aggregateConsistent: true },
    }), NOW);
    expect(result.state).toBe("UNAVAILABLE");
  });
});
