import type {
  BandarBiasCheck,
  BandarSponsorshipDirection,
  BandarSponsorshipLens,
  BandarSponsorshipRow,
  BandarShareSplitSource,
} from "@/features/bandar-sponsorship/types";

export type BandarDailySignalInput = {
  tradeDate: string;
  aggressiveBuyValue: string | number | bigint;
  aggressiveSellValue: string | number | bigint;
  passiveBuyValue: string | number | bigint;
  passiveSellValue: string | number | bigint;
  totalNetValue: string | number | bigint;
  bigplayerNetValue: string | number | bigint;
  retailNetValue: string | number | bigint;
  bigplayerSharePct: number;
  retailSharePct: number;
  bigplayerVsRetailDirection: "ACCUM" | "DIST" | "NEUTRAL";
  totalSequences: number;
  dayChangePercentage: number | null;
};

export type BandarTierSignalInput = {
  tier: number;
  aggressiveBuyValue: string | number | bigint;
  aggressiveSellValue: string | number | bigint;
  passiveBuyValue: string | number | bigint;
  passiveSellValue: string | number | bigint;
  netValue: string | number | bigint;
};

export type BandarBrokerCohortInput = {
  brokerCode: string;
  activeDays: number;
  buyPresenceDays: number;
  sellPresenceDays: number;
  aggressiveBuyValue: string | number | bigint;
  aggressiveSellValue: string | number | bigint;
  passiveBuyValue: string | number | bigint;
  passiveSellValue: string | number | bigint;
  latestBuyValue: string | number | bigint;
  latestSellValue: string | number | bigint;
  latestTier: number | null;
};

export type ScoreBandarSponsorshipInput = {
  stockSymbol: string;
  stockName: string | null;
  stockIconUrl: string | null;
  lens: BandarSponsorshipLens;
  latestDaily: BandarDailySignalInput;
  history: BandarDailySignalInput[];
  tiers: BandarTierSignalInput[];
  brokerCohorts: BandarBrokerCohortInput[];
  lastPrice: number | null;
  windowChangePercentage: number | null;
};

const TIER_WEIGHTS: Record<number, number> = {
  1: 1,
  2: 0.9,
  3: 0.8,
  4: 0.68,
  5: 0.48,
  6: 0.34,
  7: 0.16,
  8: 0.1,
  9: 0.05,
  10: 0.02,
};

function toNumber(value: string | number | bigint | null | undefined) {
  if (typeof value === "bigint") {
    return Number(value);
  }

  if (typeof value === "number") {
    return Number.isFinite(value) ? value : 0;
  }

  if (typeof value === "string" && value.trim().length > 0) {
    return Number(value);
  }

  return 0;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(value, max));
}

function safeDivide(numerator: number, denominator: number) {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return 0;
  }

  return numerator / denominator;
}

function toRoundedScore(value: number) {
  return Math.round(clamp(value, 0, 100));
}

export function resolveBandarShareSplit(input: {
  bigplayerSharePct: number;
  retailSharePct: number;
  bigplayerNetValue: string | number | bigint;
  retailNetValue: string | number | bigint;
}): {
  bigplayerSharePct: number;
  retailSharePct: number;
  shareSplitSource: BandarShareSplitSource;
} {
  const reportedBig = Number.isFinite(input.bigplayerSharePct) ? Math.max(input.bigplayerSharePct, 0) : 0;
  const reportedRetail = Number.isFinite(input.retailSharePct) ? Math.max(input.retailSharePct, 0) : 0;
  const reportedTotal = reportedBig + reportedRetail;

  if (reportedTotal >= 99 && reportedTotal <= 101) {
    return {
      bigplayerSharePct: Number(reportedBig.toFixed(2)),
      retailSharePct: Number(reportedRetail.toFixed(2)),
      shareSplitSource: "reported",
    };
  }

  const bigplayerAbs = Math.abs(toNumber(input.bigplayerNetValue));
  const retailAbs = Math.abs(toNumber(input.retailNetValue));
  const totalAbs = bigplayerAbs + retailAbs;

  if (totalAbs > 0) {
    return {
      bigplayerSharePct: Number(((bigplayerAbs / totalAbs) * 100).toFixed(2)),
      retailSharePct: Number(((retailAbs / totalAbs) * 100).toFixed(2)),
      shareSplitSource: "normalized",
    };
  }

  return {
    bigplayerSharePct: 0,
    retailSharePct: 0,
    shareSplitSource: "unavailable",
  };
}

function pickDirection(
  latestDaily: BandarDailySignalInput,
): BandarSponsorshipDirection {
  if (latestDaily.bigplayerVsRetailDirection === "ACCUM") {
    return "ACCUM";
  }

  if (latestDaily.bigplayerVsRetailDirection === "DIST") {
    return "DIST";
  }

  const bigplayerNetValue = toNumber(latestDaily.bigplayerNetValue);
  if (bigplayerNetValue > 0) {
    return "ACCUM";
  }

  if (bigplayerNetValue < 0) {
    return "DIST";
  }

  return "NEUTRAL";
}

function getHistoryDirection(point: BandarDailySignalInput): BandarSponsorshipDirection {
  if (point.bigplayerVsRetailDirection === "ACCUM") {
    return "ACCUM";
  }

  if (point.bigplayerVsRetailDirection === "DIST") {
    return "DIST";
  }

  const bigplayerNetValue = toNumber(point.bigplayerNetValue);
  if (bigplayerNetValue > 0) {
    return "ACCUM";
  }

  if (bigplayerNetValue < 0) {
    return "DIST";
  }

  return "NEUTRAL";
}

function summarizeTierSupport(
  tiers: BandarTierSignalInput[],
  direction: BandarSponsorshipDirection,
) {
  let supportWeighted = 0;
  let counterWeighted = 0;
  let supportTotal = 0;
  let supportHighTierTotal = 0;
  let aggressiveSupport = 0;
  let aggressiveCounter = 0;
  let passiveSupport = 0;
  let passiveCounter = 0;

  for (const tier of tiers) {
    const aggressiveBuy = toNumber(tier.aggressiveBuyValue);
    const aggressiveSell = toNumber(tier.aggressiveSellValue);
    const passiveBuy = toNumber(tier.passiveBuyValue);
    const passiveSell = toNumber(tier.passiveSellValue);
    const tierWeight = TIER_WEIGHTS[tier.tier] ?? 0.02;

    const supportValue =
      direction === "DIST"
        ? aggressiveSell + passiveSell
        : aggressiveBuy + passiveBuy;
    const counterValue =
      direction === "DIST"
        ? aggressiveBuy + passiveBuy
        : aggressiveSell + passiveSell;

    supportWeighted += supportValue * tierWeight;
    counterWeighted += counterValue * tierWeight;
    supportTotal += supportValue;
    if (tier.tier <= 4) {
      supportHighTierTotal += supportValue;
    }

    aggressiveSupport += direction === "DIST" ? aggressiveSell : aggressiveBuy;
    aggressiveCounter += direction === "DIST" ? aggressiveBuy : aggressiveSell;
    passiveSupport += direction === "DIST" ? passiveSell : passiveBuy;
    passiveCounter += direction === "DIST" ? passiveBuy : passiveSell;
  }

  return {
    supportWeighted,
    counterWeighted,
    supportTotal,
    supportHighTierTotal,
    aggressiveSupport,
    aggressiveCounter,
    passiveSupport,
    passiveCounter,
  };
}

function summarizeBrokerCohorts(
  brokerCohorts: BandarBrokerCohortInput[],
  direction: BandarSponsorshipDirection,
) {
  const summaries = brokerCohorts.map((broker) => {
    const buyValue = toNumber(broker.aggressiveBuyValue) + toNumber(broker.passiveBuyValue);
    const sellValue = toNumber(broker.aggressiveSellValue) + toNumber(broker.passiveSellValue);
    const latestBuyValue = toNumber(broker.latestBuyValue);
    const latestSellValue = toNumber(broker.latestSellValue);

    const supportValue = direction === "DIST" ? sellValue : buyValue;
    const counterValue = direction === "DIST" ? buyValue : sellValue;
    const currentSupportValue = direction === "DIST" ? latestSellValue : latestBuyValue;
    const currentCounterValue = direction === "DIST" ? latestBuyValue : latestSellValue;
    const sponsorDays = direction === "DIST" ? broker.sellPresenceDays : broker.buyPresenceDays;
    const counterDays = direction === "DIST" ? broker.buyPresenceDays : broker.sellPresenceDays;

    return {
      ...broker,
      supportValue,
      counterValue,
      currentSupportValue,
      currentCounterValue,
      sponsorDays,
      counterDays,
    };
  });

  const supportBrokers = summaries
    .filter((broker) => broker.supportValue > 0)
    .sort((left, right) => {
      if (right.currentSupportValue !== left.currentSupportValue) {
        return right.currentSupportValue - left.currentSupportValue;
      }
      return right.supportValue - left.supportValue;
    });

  const counterBrokers = summaries
    .filter((broker) => broker.counterValue > 0)
    .sort((left, right) => {
      if (right.currentCounterValue !== left.currentCounterValue) {
        return right.currentCounterValue - left.currentCounterValue;
      }
      return right.counterValue - left.counterValue;
    });

  const supportTotal = supportBrokers.reduce((sum, broker) => sum + broker.supportValue, 0);
  const topSupportValue = supportBrokers[0]?.supportValue ?? 0;
  const sponsorConcentrationPct = safeDivide(topSupportValue, supportTotal) * 100;
  const recurringSponsorCount = supportBrokers.filter((broker) => broker.sponsorDays >= 2).length;

  return {
    supportBrokers,
    counterBrokers,
    sponsorBrokerCount: supportBrokers.length,
    recurringSponsorCount,
    sponsorConcentrationPct,
  };
}

function buildReasons(params: {
  direction: BandarSponsorshipDirection;
  alignmentScore: number;
  tierQualityScore: number;
  intentScore: number;
  persistenceCount: number;
  recurringSponsorCount: number;
  priceAcceptanceScore: number;
  supportBrokerCount: number;
}) {
  const reasons: string[] = [];

  if (params.direction === "ACCUM") {
    reasons.push("Bandar side masih akumulasi");
  } else if (params.direction === "DIST") {
    reasons.push("Bandar side masih distribusi");
  }

  if (params.alignmentScore >= 72) {
    reasons.push("Big player vs crowd terpisah jelas");
  }

  if (params.tierQualityScore >= 70) {
    reasons.push("Dukungan terkonsentrasi di tier besar");
  }

  if (params.intentScore >= 64) {
    reasons.push("Aggressive intent masih dominan");
  }

  if (params.persistenceCount >= 3) {
    reasons.push(`Persistensi ${params.persistenceCount} sesi beruntun`);
  }

  if (params.recurringSponsorCount >= 2) {
    reasons.push("Cohort broker berulang ikut support");
  }

  if (params.supportBrokerCount >= 3) {
    reasons.push("Sponsor tidak terlalu sempit");
  }

  if (params.priceAcceptanceScore >= 62) {
    reasons.push("Harga menerima flow dengan sehat");
  }

  return reasons.slice(0, 4);
}

function buildWarnings(params: {
  direction: BandarSponsorshipDirection;
  trapRiskScore: number;
  priceAcceptanceScore: number;
  sponsorConcentrationPct: number;
  aggressiveSupport: number;
  passiveSupport: number;
  recurringSponsorCount: number;
  alignmentScore: number;
}) {
  const warnings: string[] = [];

  if (params.direction === "NEUTRAL") {
    warnings.push("Arah bandar belum cukup tegas");
  }

  if (params.priceAcceptanceScore < 45) {
    warnings.push("Harga belum mengonfirmasi flow");
  }

  if (params.passiveSupport > params.aggressiveSupport * 1.15) {
    warnings.push("Support lebih banyak pasif daripada agresif");
  }

  if (params.sponsorConcentrationPct >= 72) {
    warnings.push("Sponsor terlalu terkonsentrasi pada satu broker");
  }

  if (params.recurringSponsorCount <= 1) {
    warnings.push("Persistensi cohort broker masih tipis");
  }

  if (params.alignmentScore < 50) {
    warnings.push("Crowd conflict masih tinggi");
  }

  if (params.trapRiskScore >= 60) {
    warnings.push("Trap risk sudah masuk level tinggi");
  }

  return warnings.slice(0, 4);
}

function rankScoreForLens(params: {
  lens: BandarSponsorshipLens;
  alignmentScore: number;
  tierQualityScore: number;
  intentScore: number;
  persistenceScore: number;
  breadthScore: number;
  priceAcceptanceScore: number;
  trapRiskScore: number;
}) {
  if (params.lens === "aggressive") {
    return toRoundedScore(
      params.alignmentScore * 0.14 +
      params.tierQualityScore * 0.24 +
      params.intentScore * 0.26 +
      params.persistenceScore * 0.12 +
      params.breadthScore * 0.12 +
      params.priceAcceptanceScore * 0.08 -
      params.trapRiskScore * 0.1
    );
  }

  if (params.lens === "confirmed") {
    return toRoundedScore(
      params.alignmentScore * 0.18 +
      params.tierQualityScore * 0.16 +
      params.intentScore * 0.1 +
      params.persistenceScore * 0.22 +
      params.breadthScore * 0.1 +
      params.priceAcceptanceScore * 0.26 -
      params.trapRiskScore * 0.12
    );
  }

  return toRoundedScore(
    params.alignmentScore * 0.18 +
    params.tierQualityScore * 0.2 +
    params.intentScore * 0.18 +
    params.persistenceScore * 0.16 +
    params.breadthScore * 0.12 +
    params.priceAcceptanceScore * 0.16 -
    params.trapRiskScore * 0.14
  );
}

export function buildBandarBiasChecks(row: BandarSponsorshipRow): BandarBiasCheck[] {
  const aggressiveIntentStatus =
    row.intentScore >= 68 ? "PASS" : row.intentScore >= 52 ? "WATCH" : "FAIL";
  const tierSupportStatus =
    row.tierQualityScore >= 70 ? "PASS" : row.tierQualityScore >= 52 ? "WATCH" : "FAIL";
  const cohortBreadthStatus =
    row.breadthScore >= 60 ? "PASS" : row.breadthScore >= 45 ? "WATCH" : "FAIL";
  const priceAcceptanceStatus =
    row.priceAcceptanceScore >= 62 ? "PASS" : row.priceAcceptanceScore >= 45 ? "WATCH" : "FAIL";
  const crowdConflictStatus =
    row.alignmentScore >= 68 ? "PASS" : row.alignmentScore >= 50 ? "WATCH" : "FAIL";
  const trapRiskStatus =
    row.trapRiskScore < 35 ? "PASS" : row.trapRiskScore < 60 ? "WATCH" : "FAIL";

  return [
    {
      label: "Aggressive Intent",
      status: aggressiveIntentStatus,
      description:
        aggressiveIntentStatus === "PASS"
          ? "Sponsor side masih mendorong flow secara agresif."
          : aggressiveIntentStatus === "WATCH"
            ? "Intent masih ada, tetapi belum dominan."
            : "Flow sponsor terlalu pasif atau kalah agresif.",
    },
    {
      label: "Tier Quality",
      status: tierSupportStatus,
      description:
        tierSupportStatus === "PASS"
          ? "Dukungan datang dari tier besar dan transisi yang sehat."
          : tierSupportStatus === "WATCH"
            ? "Tier besar masih hadir, tapi tidak dominan."
            : "Flow terlalu banyak turun ke tier kecil.",
    },
    {
      label: "Broker Breadth",
      status: cohortBreadthStatus,
      description:
        cohortBreadthStatus === "PASS"
          ? "Sponsor tersebar di beberapa broker, tidak terlalu sempit."
          : cohortBreadthStatus === "WATCH"
            ? "Breadth cukup, tetapi cohort belum benar-benar tebal."
            : "Sponsor terlalu terpusat dan rawan bias satu broker.",
    },
    {
      label: "Price Acceptance",
      status: priceAcceptanceStatus,
      description:
        priceAcceptanceStatus === "PASS"
          ? "Harga masih menerima flow dengan baik."
          : priceAcceptanceStatus === "WATCH"
            ? "Harga belum menolak, tetapi juga belum kuat."
            : "Harga menolak flow sehingga rawan false sponsorship.",
    },
    {
      label: "Crowd Conflict",
      status: crowdConflictStatus,
      description:
        crowdConflictStatus === "PASS"
          ? "Posisi bandar versus crowd cukup jelas dan mudah dibaca."
          : crowdConflictStatus === "WATCH"
            ? "Masih ada overlap antara bandar dan crowd."
            : "Crowd conflict tinggi, mudah menipu bila cuma baca brokerflow.",
    },
    {
      label: "Trap Risk",
      status: trapRiskStatus,
      description:
        trapRiskStatus === "PASS"
          ? "Trap risk masih rendah."
          : trapRiskStatus === "WATCH"
            ? "Ada beberapa bias yang perlu diawasi."
            : "Kombinasi flow dan harga menunjukkan trap risk tinggi.",
    },
  ];
}

export function scoreBandarSponsorship(
  input: ScoreBandarSponsorshipInput,
): BandarSponsorshipRow {
  const direction = pickDirection(input.latestDaily);
  const bigplayerNetValue = toNumber(input.latestDaily.bigplayerNetValue);
  const retailNetValue = toNumber(input.latestDaily.retailNetValue);
  const shareSplit = resolveBandarShareSplit(input.latestDaily);
  const tierSummary = summarizeTierSupport(input.tiers, direction);
  const brokerSummary = summarizeBrokerCohorts(input.brokerCohorts, direction);

  const bigplayerAbs = Math.abs(bigplayerNetValue);
  const retailAbs = Math.abs(retailNetValue);
  const oppositionRatio =
    direction === "DIST"
      ? retailNetValue > 0
        ? Math.min(safeDivide(retailAbs, Math.max(bigplayerAbs, 1)), 1.2)
        : -Math.min(safeDivide(retailAbs, Math.max(bigplayerAbs, 1)), 1.2)
      : retailNetValue < 0
        ? Math.min(safeDivide(retailAbs, Math.max(bigplayerAbs, 1)), 1.2)
        : -Math.min(safeDivide(retailAbs, Math.max(bigplayerAbs, 1)), 1.2);

  const alignmentScore = toRoundedScore(
    58 +
    oppositionRatio * 24 +
    (shareSplit.bigplayerSharePct - 50) * 0.34 +
    (input.latestDaily.bigplayerVsRetailDirection === direction ? 8 : 0)
  );

  const weightedTierEdge = safeDivide(
    tierSummary.supportWeighted - tierSummary.counterWeighted,
    tierSummary.supportWeighted + tierSummary.counterWeighted,
  );
  const highTierSupportRatio = safeDivide(
    tierSummary.supportHighTierTotal,
    tierSummary.supportTotal,
  );
  const tierQualityScore = toRoundedScore(
    52 + weightedTierEdge * 28 + highTierSupportRatio * 28
  );

  const aggressiveShare = safeDivide(
    tierSummary.aggressiveSupport,
    tierSummary.aggressiveSupport + tierSummary.passiveSupport,
  );
  const aggressiveEdge = safeDivide(
    tierSummary.aggressiveSupport - tierSummary.aggressiveCounter,
    tierSummary.aggressiveSupport + tierSummary.aggressiveCounter,
  );
  const intentScore = toRoundedScore(
    aggressiveShare * 62 + ((aggressiveEdge + 1) / 2) * 38
  );

  let persistenceCount = 0;
  for (const point of input.history) {
    const pointDirection = getHistoryDirection(point);
    if (pointDirection !== direction) {
      break;
    }

    const pointBigplayerNet = toNumber(point.bigplayerNetValue);
    if (direction === "ACCUM" && pointBigplayerNet <= 0) {
      break;
    }
    if (direction === "DIST" && pointBigplayerNet >= 0) {
      break;
    }

    persistenceCount += 1;
  }

  const historyDirectionShare = safeDivide(
    input.history.filter((point) => getHistoryDirection(point) === direction).length,
    Math.max(input.history.length, 1),
  );
  const persistenceScore = toRoundedScore(
    persistenceCount * 12 +
    historyDirectionShare * 26 +
    brokerSummary.recurringSponsorCount * 10
  );

  const breadthScore = toRoundedScore(
    Math.min(brokerSummary.sponsorBrokerCount, 5) * 12 +
    brokerSummary.recurringSponsorCount * 10 +
    (1 - safeDivide(brokerSummary.sponsorConcentrationPct, 100)) * 38
  );

  const dayChange = input.latestDaily.dayChangePercentage;
  const windowChange = input.windowChangePercentage;
  const dayAcceptance =
    direction === "NEUTRAL"
      ? 50
      : dayChange === null
      ? 50
      : direction === "DIST"
        ? clamp(50 - dayChange * 8, 0, 100)
        : clamp(50 + dayChange * 8, 0, 100);
  const windowAcceptance =
    direction === "NEUTRAL"
      ? 50
      : windowChange === null
      ? 50
      : direction === "DIST"
        ? clamp(50 - windowChange * 3.2, 0, 100)
        : clamp(50 + windowChange * 3.2, 0, 100);
  const priceAcceptanceScore = toRoundedScore(dayAcceptance * 0.6 + windowAcceptance * 0.4);

  const trapRiskScore = toRoundedScore(
    (direction === "NEUTRAL" ? 32 : 0) +
    (tierSummary.passiveSupport > tierSummary.aggressiveSupport * 1.15 ? 16 : 0) +
    (highTierSupportRatio < 0.4 ? 10 : 0) +
    (direction === "ACCUM" && retailNetValue >= 0 ? 12 : 0) +
    (direction === "DIST" && retailNetValue <= 0 ? 12 : 0) +
    (priceAcceptanceScore < 45 ? 20 : priceAcceptanceScore < 56 ? 10 : 0) +
    (brokerSummary.sponsorConcentrationPct >= 72 ? 14 : brokerSummary.sponsorConcentrationPct >= 60 ? 8 : 0) +
    (brokerSummary.recurringSponsorCount <= 1 ? 12 : 0) +
    (tierSummary.counterWeighted > tierSummary.supportWeighted * 0.78 ? 10 : 0)
  );

  const sponsorScore = toRoundedScore(
    alignmentScore * 0.18 +
    tierQualityScore * 0.2 +
    intentScore * 0.18 +
    persistenceScore * 0.16 +
    breadthScore * 0.12 +
    priceAcceptanceScore * 0.16 -
    trapRiskScore * 0.14
  );

  const rankScore = rankScoreForLens({
    lens: input.lens,
    alignmentScore,
    tierQualityScore,
    intentScore,
    persistenceScore,
    breadthScore,
    priceAcceptanceScore,
    trapRiskScore,
  });

  const reasons = buildReasons({
    direction,
    alignmentScore,
    tierQualityScore,
    intentScore,
    persistenceCount,
    recurringSponsorCount: brokerSummary.recurringSponsorCount,
    priceAcceptanceScore,
    supportBrokerCount: brokerSummary.sponsorBrokerCount,
  });

  const warnings = buildWarnings({
    direction,
    trapRiskScore,
    priceAcceptanceScore,
    sponsorConcentrationPct: brokerSummary.sponsorConcentrationPct,
    aggressiveSupport: tierSummary.aggressiveSupport,
    passiveSupport: tierSummary.passiveSupport,
    recurringSponsorCount: brokerSummary.recurringSponsorCount,
    alignmentScore,
  });

  return {
    stockSymbol: input.stockSymbol,
    stockName: input.stockName,
    stockIconUrl: input.stockIconUrl,
    tradeDate: input.latestDaily.tradeDate,
    sponsorDirection: direction,
    sponsorScore,
    rankScore,
    alignmentScore,
    tierQualityScore,
    intentScore,
    persistenceScore,
    breadthScore,
    priceAcceptanceScore,
    trapRiskScore,
    lastPrice: input.lastPrice,
    dayChangePercentage: input.latestDaily.dayChangePercentage,
    windowChangePercentage: input.windowChangePercentage,
    totalNetValue: String(input.latestDaily.totalNetValue),
    bigplayerNetValue: String(input.latestDaily.bigplayerNetValue),
    retailNetValue: String(input.latestDaily.retailNetValue),
    bigplayerSharePct: shareSplit.bigplayerSharePct,
    retailSharePct: shareSplit.retailSharePct,
    shareSplitSource: shareSplit.shareSplitSource,
    totalSequences: input.latestDaily.totalSequences,
    sponsorBrokerCount: brokerSummary.sponsorBrokerCount,
    recurringSponsorCount: brokerSummary.recurringSponsorCount,
    sponsorConcentrationPct: Number(brokerSummary.sponsorConcentrationPct.toFixed(2)),
    topSponsorBrokers: brokerSummary.supportBrokers.slice(0, 4).map((broker) => broker.brokerCode),
    topCounterBrokers: brokerSummary.counterBrokers.slice(0, 4).map((broker) => broker.brokerCode),
    reasons,
    warnings,
  };
}
