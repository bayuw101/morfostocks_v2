import { describe, expect, it } from "vitest";

import { resolveBrokerflowFrequencySignal } from "@/features/brokerflow/frequency-direction";

describe("brokerflow frequency direction", () => {
  it("marks sell-dominant frequency as accumulation", () => {
    const signal = resolveBrokerflowFrequencySignal({
      buyFrequency: 6,
      sellFrequency: 14,
    });

    expect(signal).toMatchObject({
      direction: "ACCUM",
      strength: 40,
      totalFrequency: 20,
    });
  });

  it("marks buy-dominant frequency as distribution", () => {
    const signal = resolveBrokerflowFrequencySignal({
      buyFrequency: 18,
      sellFrequency: 6,
    });

    expect(signal).toMatchObject({
      direction: "DIST",
      strength: 50,
      totalFrequency: 24,
    });
  });

  it("falls back to neutral when imbalance is too small", () => {
    const signal = resolveBrokerflowFrequencySignal({
      buyFrequency: 11,
      sellFrequency: 10,
    });

    expect(signal).toMatchObject({
      direction: "NEUTRAL",
      strength: 5,
      totalFrequency: 21,
    });
  });

  it("returns null when a date has no transaction frequency", () => {
    expect(
      resolveBrokerflowFrequencySignal({
        buyFrequency: 0,
        sellFrequency: 0,
      }),
    ).toBeNull();
  });

  it("guards small-sample days from becoming hard signals", () => {
    const signal = resolveBrokerflowFrequencySignal({
      buyFrequency: 0,
      sellFrequency: 1,
    });

    expect(signal).toMatchObject({
      direction: "NEUTRAL",
      strength: 100,
      totalFrequency: 1,
    });
  });

  it("still allows accumulation without net-lot confirmation", () => {
    const signal = resolveBrokerflowFrequencySignal({
      buyFrequency: 6,
      sellFrequency: 14,
    });

    expect(signal).toMatchObject({
      direction: "ACCUM",
      strength: 40,
      totalFrequency: 20,
    });
  });

  it("still allows distribution without net-lot confirmation", () => {
    const signal = resolveBrokerflowFrequencySignal({
      buyFrequency: 16,
      sellFrequency: 7,
    });

    expect(signal).toMatchObject({
      direction: "DIST",
      strength: 39,
      totalFrequency: 23,
    });
  });
});
