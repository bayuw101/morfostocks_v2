export type StockDetailFrequencyPressure = {
  totalFrequency: number;
  buyFrequency: number;
  sellFrequency: number;
  buySharePct: number;
  sellSharePct: number;
  edgePct: number;
  edgeRatio: number;
  dominantSide: "accum" | "dist" | "balanced";
  shortLabel: "ACC" | "DST" | "BAL";
  label: string;
  detail: string;
};

const MIN_TOTAL_FREQUENCY = 10;
const MIN_EDGE_RATIO = 0.06;

function roundPct(value: number) {
  return Math.round(value * 10) / 10;
}

export function resolveFrequencyPressure(
  buyFrequency: number | null | undefined,
  sellFrequency: number | null | undefined,
): StockDetailFrequencyPressure {
  const safeBuyFrequency = Math.max(0, Number(buyFrequency ?? 0));
  const safeSellFrequency = Math.max(0, Number(sellFrequency ?? 0));
  const totalFrequency = safeBuyFrequency + safeSellFrequency;

  if (totalFrequency <= 0) {
    return {
      totalFrequency: 0,
      buyFrequency: 0,
      sellFrequency: 0,
      buySharePct: 0,
      sellSharePct: 0,
      edgePct: 0,
      edgeRatio: 0,
      dominantSide: "balanced",
      shortLabel: "BAL",
      label: "No pressure",
      detail: "Belum ada tape frekuensi yang cukup.",
    };
  }

  const buyShareRatio = safeBuyFrequency / totalFrequency;
  const sellShareRatio = safeSellFrequency / totalFrequency;
  const edgeRatio = Math.abs(safeBuyFrequency - safeSellFrequency) / totalFrequency;
  const buySharePct = roundPct(buyShareRatio * 100);
  const sellSharePct = roundPct(sellShareRatio * 100);
  const edgePct = roundPct(edgeRatio * 100);

  if (totalFrequency < MIN_TOTAL_FREQUENCY || edgeRatio < MIN_EDGE_RATIO) {
    return {
      totalFrequency,
      buyFrequency: safeBuyFrequency,
      sellFrequency: safeSellFrequency,
      buySharePct,
      sellSharePct,
      edgePct,
      edgeRatio,
      dominantSide: "balanced",
      shortLabel: "BAL",
      label: "Balanced pressure",
      detail: "Buy dan sell freq masih relatif imbang.",
    };
  }

  if (safeSellFrequency > safeBuyFrequency) {
    return {
      totalFrequency,
      buyFrequency: safeBuyFrequency,
      sellFrequency: safeSellFrequency,
      buySharePct,
      sellSharePct,
      edgePct,
      edgeRatio,
      dominantSide: "accum",
      shortLabel: "ACC",
      label: "Accumulation pressure",
      detail: `Sell freq lebih dominan ${edgePct.toFixed(1)}% dari total tape.`,
    };
  }

  return {
    totalFrequency,
    buyFrequency: safeBuyFrequency,
    sellFrequency: safeSellFrequency,
    buySharePct,
    sellSharePct,
    edgePct,
    edgeRatio,
    dominantSide: "dist",
    shortLabel: "DST",
    label: "Distribution pressure",
    detail: `Buy freq lebih dominan ${edgePct.toFixed(1)}% dari total tape.`,
  };
}
