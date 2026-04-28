import { formatCompactNumber, formatDateLabel, formatPrice } from "@/features/stock-detail/formatters";
import type { FundamentalGrade, FundamentalStyle } from "@/features/fundamental/types";

export { formatCompactNumber, formatDateLabel, formatPrice };

export function formatScore(value: number | null | undefined) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  return String(Math.round(value));
}

export function formatPercent(value: number | null | undefined, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  return `${value.toFixed(digits)}%`;
}

export function formatSignedPercent(value: number | null | undefined, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  const prefix = value > 0 ? "+" : "";
  return `${prefix}${value.toFixed(digits)}%`;
}

export function formatMultiple(value: number | null | undefined, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "-";
  }

  return value.toFixed(digits);
}

export function getGradeLabel(grade: FundamentalGrade) {
  if (grade === "elite") {
    return "Elite";
  }

  if (grade === "solid") {
    return "Solid";
  }

  if (grade === "watch") {
    return "Watch";
  }

  return "Fragile";
}

export function getGradeBadgeClass(grade: FundamentalGrade) {
  if (grade === "elite") {
    return "border-emerald-500/30 bg-emerald-500/12 text-emerald-800";
  }

  if (grade === "solid") {
    return "border-sky-500/30 bg-sky-500/12 text-sky-800";
  }

  if (grade === "watch") {
    return "border-amber-500/30 bg-amber-500/14 text-amber-800";
  }

  return "border-rose-500/30 bg-rose-500/12 text-rose-800";
}

export function getGradeDotClass(grade: FundamentalGrade) {
  if (grade === "elite") {
    return "bg-emerald-600";
  }

  if (grade === "solid") {
    return "bg-sky-600";
  }

  if (grade === "watch") {
    return "bg-amber-600";
  }

  return "bg-rose-600";
}

export function getStyleLabel(style: FundamentalStyle) {
  if (style === "compounder") {
    return "Compounder";
  }

  if (style === "deep-value") {
    return "Deep Value";
  }

  if (style === "growth") {
    return "Growth";
  }

  if (style === "turnaround") {
    return "Turnaround";
  }

  return "Balanced";
}

export function getStyleBadgeClass(style: FundamentalStyle) {
  if (style === "compounder") {
    return "border-emerald-500/25 bg-emerald-500/10 text-emerald-800";
  }

  if (style === "deep-value") {
    return "border-blue-500/25 bg-blue-500/10 text-blue-800";
  }

  if (style === "growth") {
    return "border-violet-500/25 bg-violet-500/10 text-violet-800";
  }

  if (style === "turnaround") {
    return "border-amber-500/25 bg-amber-500/10 text-amber-800";
  }

  return "border-slate-400/25 bg-slate-500/10 text-slate-800";
}

export function getStyleDotClass(style: FundamentalStyle) {
  if (style === "compounder") {
    return "bg-emerald-600";
  }

  if (style === "deep-value") {
    return "bg-blue-600";
  }

  if (style === "growth") {
    return "bg-violet-600";
  }

  if (style === "turnaround") {
    return "bg-amber-600";
  }

  return "bg-slate-600";
}

export function getScoreBandClass(score: number | null | undefined) {
  if (score === null || score === undefined || Number.isNaN(score)) {
    return "text-[color:var(--muted-foreground)]";
  }

  if (score >= 75) {
    return "text-emerald-600";
  }

  if (score >= 60) {
    return "text-sky-600";
  }

  if (score >= 45) {
    return "text-amber-600";
  }

  return "text-rose-600";
}

export function getRiskTone(value: number | null | undefined, inverse = false) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return "text-[color:var(--muted-foreground)]";
  }

  if (value === 0) {
    return "text-[color:var(--muted-foreground)]";
  }

  const positiveClass = inverse ? "text-rose-600" : "text-emerald-600";
  const negativeClass = inverse ? "text-emerald-600" : "text-rose-600";
  return value > 0 ? positiveClass : negativeClass;
}
