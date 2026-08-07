import { buildOwnershipInvestorNameKey } from "@/features/ownership/ownership-investor-key";
import type { OwnershipChange, OwnershipHolding } from "@/features/ownership/types";

export type OwnershipAuditIssue = {
  severity: "warning" | "error";
  code: string;
  message: string;
  count: number;
  examples: Array<Record<string, string | number>>;
};

export type OwnershipAuditReport = {
  rowsCount: number;
  symbolsCount: number;
  investorsCount: number;
  issues: OwnershipAuditIssue[];
};

function holderKey(row: Pick<OwnershipHolding, "stockSymbol" | "investorName">) {
  return `${row.stockSymbol.trim().toUpperCase()}_|_${buildOwnershipInvestorNameKey(row.investorName)}`;
}

export function auditOwnershipSnapshot(rows: OwnershipHolding[]): OwnershipAuditReport {
  const issues: OwnershipAuditIssue[] = [];
  const symbols = new Set<string>();
  const investors = new Set<string>();
  const keys = new Map<string, OwnershipHolding[]>();
  const totalMismatch: OwnershipHolding[] = [];

  for (const row of rows) {
    symbols.add(row.stockSymbol);
    investors.add(row.investorName);
    const key = holderKey(row);
    keys.set(key, [...(keys.get(key) ?? []), row]);

    if (row.holdingsScripless + row.holdingsScrip !== row.totalHoldingShares) {
      totalMismatch.push(row);
    }
  }

  const duplicateRows = Array.from(keys.values()).filter((group) => group.length > 1);
  if (duplicateRows.length > 0) {
    issues.push({
      severity: "error",
      code: "duplicate_holder_key",
      message: "Multiple rows map to the same normalized holder key.",
      count: duplicateRows.length,
      examples: duplicateRows.slice(0, 10).map((group) => ({
        stockSymbol: group[0]?.stockSymbol ?? "",
        investors: group.map((row) => row.investorName).join(" | "),
        rows: group.length,
      })),
    });
  }

  if (totalMismatch.length > 0) {
    issues.push({
      severity: "warning",
      code: "total_holding_mismatch",
      message: "Rows where scripless + scrip does not equal total holding shares.",
      count: totalMismatch.length,
      examples: totalMismatch.slice(0, 10).map((row) => ({
        stockSymbol: row.stockSymbol,
        investorName: row.investorName,
        scripless: row.holdingsScripless.toString(),
        scrip: row.holdingsScrip.toString(),
        total: row.totalHoldingShares.toString(),
      })),
    });
  }

  return {
    rowsCount: rows.length,
    symbolsCount: symbols.size,
    investorsCount: investors.size,
    issues,
  };
}

export function findPossibleOwnershipRenamePairs(changes: OwnershipChange[]) {
  const addedByMonthSymbolShares = new Map<string, OwnershipChange[]>();
  const removedByMonthSymbolShares = new Map<string, OwnershipChange[]>();

  for (const change of changes) {
    if (change.changeType !== "added" && change.changeType !== "removed") continue;
    const shares = change.changeType === "added"
      ? change.newTotalHoldingShares
      : change.previousTotalHoldingShares;
    const key = `${change.snapshotDate}_${change.stockSymbol}_${shares.toString()}`;
    const target = change.changeType === "added" ? addedByMonthSymbolShares : removedByMonthSymbolShares;
    target.set(key, [...(target.get(key) ?? []), change]);
  }

  const pairs: Array<{ snapshotDate: string; stockSymbol: string; shares: string; removed: string; added: string }> = [];
  for (const [key, removedRows] of removedByMonthSymbolShares) {
    const addedRows = addedByMonthSymbolShares.get(key) ?? [];
    for (const removed of removedRows) {
      for (const added of addedRows) {
        pairs.push({
          snapshotDate: added.snapshotDate,
          stockSymbol: added.stockSymbol,
          shares: added.newTotalHoldingShares.toString(),
          removed: removed.investorName,
          added: added.investorName,
        });
      }
    }
  }

  return pairs;
}
