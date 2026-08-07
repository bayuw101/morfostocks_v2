import type { LiveMarketDepthLevel } from "../live/market-data-parser";
import type { NetPressureOpportunity } from "./net-pressure-intelligence";

export type FocusDepthSideSnapshot = {
  levels: LiveMarketDepthLevel[];
  sourceTimestampRaw?: string;
  receivedAt: number;
  aggregateConsistent?: boolean;
};

export type FocusBookSnapshot = {
  symbol: string;
  bid: FocusDepthSideSnapshot | null;
  offer: FocusDepthSideSnapshot | null;
  previousBid: FocusDepthSideSnapshot | null;
  previousOffer: FocusDepthSideSnapshot | null;
  updateCount: number;
};

export type BookConfirmationState =
  | "SUPPORTIVE"
  | "ABSORBING"
  | "FRAGILE"
  | "MIXED"
  | "STALE"
  | "UNAVAILABLE";

export type BookConfirmation = {
  state: BookConfirmationState;
  label: string;
  reasons: string[];
  metrics: {
    spread: number | null;
    top1Imbalance: number | null;
    top3Imbalance: number | null;
    opposingDepthChangePct: number | null;
    bestBidMove: number | null;
    bestOfferMove: number | null;
    bidAgeMs: number | null;
    offerAgeMs: number | null;
  };
  quality: "GOOD" | "DEGRADED" | "STALE" | "UNAVAILABLE";
};

export type BookConfirmationOptions = {
  staleAfterMs?: number;
  maxSideSkewMs?: number;
  fragileTop3Lots?: number;
};

const DEFAULT_OPTIONS = {
  staleAfterMs: 5_000,
  maxSideSkewMs: 2_000,
  fragileTop3Lots: 20_000,
} satisfies Required<BookConfirmationOptions>;

function sumShares(levels: LiveMarketDepthLevel[], count: number) {
  return levels.slice(0, count).reduce((sum, level) => sum + level.volume, 0);
}

function imbalance(bidShares: number, offerShares: number) {
  const total = bidShares + offerShares;
  return total > 0 ? (bidShares - offerShares) / total : null;
}

function percentChange(current: number, previous: number) {
  return previous > 0 ? ((current - previous) / previous) * 100 : null;
}

function unavailable(state: "STALE" | "UNAVAILABLE", reasons: string[], metrics: BookConfirmation["metrics"]): BookConfirmation {
  return {
    state,
    label: state === "STALE" ? "Waiting for fresh book" : "Book unavailable",
    reasons,
    metrics,
    quality: state,
  };
}

export function deriveBookConfirmation(
  opportunity: NetPressureOpportunity,
  snapshot: FocusBookSnapshot | null,
  now = Date.now(),
  inputOptions: BookConfirmationOptions = {},
): BookConfirmation {
  const options = { ...DEFAULT_OPTIONS, ...inputOptions };
  const emptyMetrics: BookConfirmation["metrics"] = {
    spread: null,
    top1Imbalance: null,
    top3Imbalance: null,
    opposingDepthChangePct: null,
    bestBidMove: null,
    bestOfferMove: null,
    bidAgeMs: null,
    offerAgeMs: null,
  };

  if (!snapshot?.bid?.levels[0] || !snapshot.offer?.levels[0]) {
    return unavailable("UNAVAILABLE", ["Both BID and OFFER snapshots are required"], emptyMetrics);
  }

  const bidAgeMs = Math.max(0, now - snapshot.bid.receivedAt);
  const offerAgeMs = Math.max(0, now - snapshot.offer.receivedAt);
  const sideSkewMs = Math.abs(snapshot.bid.receivedAt - snapshot.offer.receivedAt);
  const bestBid = snapshot.bid.levels[0].price;
  const bestOffer = snapshot.offer.levels[0].price;
  const bidTop1 = sumShares(snapshot.bid.levels, 1);
  const offerTop1 = sumShares(snapshot.offer.levels, 1);
  const bidTop3 = sumShares(snapshot.bid.levels, 3);
  const offerTop3 = sumShares(snapshot.offer.levels, 3);
  const previousBestBid = snapshot.previousBid?.levels[0]?.price ?? null;
  const previousBestOffer = snapshot.previousOffer?.levels[0]?.price ?? null;
  const previousOpposingDepth = opportunity.bias === "BEARISH"
    ? snapshot.previousBid ? sumShares(snapshot.previousBid.levels, 3) : 0
    : snapshot.previousOffer ? sumShares(snapshot.previousOffer.levels, 3) : 0;
  const currentOpposingDepth = opportunity.bias === "BEARISH" ? bidTop3 : offerTop3;
  const metrics: BookConfirmation["metrics"] = {
    spread: bestOffer - bestBid,
    top1Imbalance: imbalance(bidTop1, offerTop1),
    top3Imbalance: imbalance(bidTop3, offerTop3),
    opposingDepthChangePct: percentChange(currentOpposingDepth, previousOpposingDepth),
    bestBidMove: previousBestBid === null ? null : bestBid - previousBestBid,
    bestOfferMove: previousBestOffer === null ? null : bestOffer - previousBestOffer,
    bidAgeMs,
    offerAgeMs,
  };

  if (
    bidAgeMs > options.staleAfterMs ||
    offerAgeMs > options.staleAfterMs ||
    sideSkewMs > options.maxSideSkewMs
  ) {
    return unavailable("STALE", ["BID/OFFER state is stale or not synchronized"], metrics);
  }

  const aggregateMismatch =
    snapshot.bid.aggregateConsistent === false || snapshot.offer.aggregateConsistent === false;
  if (aggregateMismatch) {
    return {
      state: "MIXED",
      label: "Book quality degraded",
      reasons: ["Declared and calculated depth aggregates do not match"],
      metrics,
      quality: "DEGRADED",
    };
  }

  const direction = opportunity.bias === "BEARISH" ? -1 : opportunity.bias === "BULLISH" ? 1 : 0;
  const directionalImbalance = (metrics.top3Imbalance ?? 0) * direction;
  const opposingDepthChange = metrics.opposingDepthChangePct;
  const directionalBestMove = direction > 0
    ? (metrics.bestBidMove ?? 0) + (metrics.bestOfferMove ?? 0)
    : -((metrics.bestBidMove ?? 0) + (metrics.bestOfferMove ?? 0));
  const pressureStrong = opportunity.score >= 55 && opportunity.agreement >= 2;
  const opposingDepthWeakening = opposingDepthChange !== null && opposingDepthChange <= -10;
  const opposingDepthRestoring = opposingDepthChange !== null && opposingDepthChange >= 10;
  const alignedDepth = directionalImbalance >= 0.08;
  const opposingTop3Lots = currentOpposingDepth / 100;

  if (pressureStrong && opposingDepthRestoring && directionalBestMove <= 0) {
    return {
      state: "ABSORBING",
      label: "Possible absorption",
      reasons: ["Opposing displayed depth restored", "Best prices did not confirm execution pressure"],
      metrics,
      quality: "GOOD",
    };
  }

  if (pressureStrong && (opposingDepthWeakening || alignedDepth) && directionalBestMove >= 0) {
    return {
      state: "SUPPORTIVE",
      label: "Book supports pressure",
      reasons: [
        opposingDepthWeakening ? "Opposing top-3 depth is weakening" : "Top-3 depth is aligned",
        "Best-price movement does not oppose the trade direction",
      ],
      metrics,
      quality: "GOOD",
    };
  }

  if (!pressureStrong && opposingTop3Lots > 0 && opposingTop3Lots <= options.fragileTop3Lots && directionalBestMove > 0) {
    return {
      state: "FRAGILE",
      label: "Fragile liquidity move",
      reasons: ["Price moved through shallow opposing depth without strong trade pressure"],
      metrics,
      quality: "GOOD",
    };
  }

  return {
    state: "MIXED",
    label: "Book evidence mixed",
    reasons: ["Fresh book evidence does not clearly confirm or reject trade pressure"],
    metrics,
    quality: "GOOD",
  };
}
