import { describe, expect, it } from "vitest";
import {
  selectEagleEyeFocusCandidates,
} from "./net-pressure-eagle-eye";
import type { NetPressureOpportunity } from "./net-pressure-intelligence";

function opportunity(
  symbol: string,
  overrides: Partial<NetPressureOpportunity> = {},
): NetPressureOpportunity {
  return {
    symbol,
    score: 60,
    bias: "BULLISH",
    confidence: "MEDIUM",
    agreement: 2,
    lastPrice: 100,
    changePct: 0,
    netValue: 300_000_000,
    whaleNetValue: 200_000_000,
    signal: null,
    reasons: ["2 windows confirm the move"],
    windows: [
      { key: "1m", buyPressure: 70, netValue: 200_000_000, whaleNetValue: 100_000_000 },
      { key: "5m", buyPressure: 68, netValue: 300_000_000, whaleNetValue: 150_000_000 },
    ],
    ...overrides,
  };
}

describe("selectEagleEyeFocusCandidates", () => {
  it("keeps the whole-market ranking but focuses only watched hot symbols", () => {
    const candidates = selectEagleEyeFocusCandidates(
      [opportunity("GOTO", { score: 90 }), opportunity("BRMS", { score: 80 }), opportunity("BUMI", { score: 70 })],
      ["BRMS", "BBCA"],
    );

    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({ symbol: "BRMS", rank: 2, watched: true });
  });

  it("ignores watched symbols that are not hot enough", () => {
    const candidates = selectEagleEyeFocusCandidates(
      [opportunity("BRMS", {
        score: 20,
        confidence: "LOW",
        bias: "NEUTRAL",
        windows: [{ key: "1m", buyPressure: 52, netValue: 10_000_000, whaleNetValue: 0 }],
      })],
      ["BRMS"],
    );

    expect(candidates).toEqual([]);
  });

  it("caps focus subscriptions deterministically in market rank order", () => {
    const opportunities = Array.from({ length: 7 }, (_, index) =>
      opportunity(`T${index}`, { score: 90 - index }),
    );
    const candidates = selectEagleEyeFocusCandidates(
      opportunities,
      opportunities.map((item) => item.symbol),
      { limit: 4 },
    );

    expect(candidates.map((item) => item.symbol)).toEqual(["T0", "T1", "T2", "T3"]);
  });

  it("handles bearish pressure symmetrically", () => {
    const [candidate] = selectEagleEyeFocusCandidates(
      [opportunity("TLKM", {
        bias: "BEARISH",
        confidence: "HIGH",
        agreement: 4,
        netValue: -500_000_000,
        whaleNetValue: -300_000_000,
      })],
      ["TLKM"],
    );

    expect(candidate).toMatchObject({
      symbol: "TLKM",
      trigger: "HIGH_CONFIDENCE",
      tradeState: "SELL_PRESSURE",
    });
  });
});
