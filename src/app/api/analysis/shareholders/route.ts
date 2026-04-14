import { createOwnershipReadRepository } from "@/features/data-platform/repositories/ownership-read-repository";
import { createPostgresExecutor } from "@/features/data-platform/runtime";
import {
  buildOwnershipInvestorDisplayName,
  buildOwnershipInvestorNameKey,
} from "@/features/ownership/ownership-investor-key";

export const dynamic = "force-dynamic";

function sumPercentages(values: number[]) {
  return values.reduce((total, value) => total + value, 0);
}

function sumBigIntStrings(values: string[]) {
  return values.reduce((total, value) => total + BigInt(value || "0"), BigInt(0)).toString();
}

function pickPreferredText(values: Array<string | null | undefined>, fallback = "") {
  return (
    values.find((value) => typeof value === "string" && value.trim().length > 0)?.trim() ?? fallback
  );
}

function pickPreferredInvestorType(values: Array<string | null | undefined>) {
  return (
    values.find(
      (value) =>
        typeof value === "string" &&
        value.trim().length > 0 &&
        value.trim().toUpperCase() !== "UNKNOWN",
    )?.trim() ?? null
  );
}

function pickScopeCode(values: Array<"D" | "F" | "U" | null | undefined>) {
  const normalized = values.filter((value): value is "D" | "F" | "U" => value === "D" || value === "F" || value === "U");
  if (normalized.length === 0) {
    return null;
  }

  const first = normalized[0];
  return normalized.every((value) => value === first) ? first : "U";
}

function latestDate(left: string | null | undefined, right: string | null | undefined) {
  const leftValue = left ?? "";
  const rightValue = right ?? "";
  return leftValue >= rightValue ? left : right;
}

function resolveMergedChangeType(params: {
  existing: "added" | "removed" | "increase" | "decrease" | null;
  incoming: "added" | "removed" | "increase" | "decrease" | null;
  mergedDelta: number | null;
}) {
  if (params.existing === "added" || params.incoming === "added") {
    return "added";
  }

  if (params.existing === "removed" || params.incoming === "removed") {
    return "removed";
  }

  if (params.mergedDelta !== null && Number.isFinite(params.mergedDelta)) {
    if (params.mergedDelta > 0) {
      return "increase";
    }

    if (params.mergedDelta < 0) {
      return "decrease";
    }
  }

  return params.incoming ?? params.existing ?? null;
}

function normalizePercentageSum(value: number) {
  return Number(value.toFixed(6));
}

function groupInvestorOverviewRows<
  T extends {
    investor_name: string;
    investor_type: string | null;
    current_positions_count: number;
    major_positions_count: number;
    total_current_percentage: number;
    largest_position_percentage: number;
    foreign_positions_count: number;
    domestic_positions_count: number;
    last_activity_date: string | null;
    added_count: number;
    removed_count: number;
    increase_count: number;
    decrease_count: number;
  },
>(rows: T[]) {
  const grouped = new Map<
    string,
    {
      row: T;
      aliases: Set<string>;
    }
  >();

  for (const row of rows) {
    const key = buildOwnershipInvestorNameKey(row.investor_name);
    const displayName = buildOwnershipInvestorDisplayName(row.investor_name);
    const existing = grouped.get(key);

    if (!existing) {
      grouped.set(key, {
        row: {
          ...row,
          investor_name: displayName,
        },
        aliases: new Set([row.investor_name]),
      });
      continue;
    }

    existing.aliases.add(row.investor_name);
    existing.row.investor_type = pickPreferredInvestorType([
      existing.row.investor_type,
      row.investor_type,
    ]);
    existing.row.current_positions_count += row.current_positions_count;
    existing.row.major_positions_count += row.major_positions_count;
    existing.row.total_current_percentage = normalizePercentageSum(
      existing.row.total_current_percentage + row.total_current_percentage,
    );
    existing.row.largest_position_percentage = Math.max(
      existing.row.largest_position_percentage,
      row.largest_position_percentage,
    );
    existing.row.foreign_positions_count += row.foreign_positions_count;
    existing.row.domestic_positions_count += row.domestic_positions_count;
    existing.row.last_activity_date =
      latestDate(existing.row.last_activity_date, row.last_activity_date) ?? null;
    existing.row.added_count += row.added_count;
    existing.row.removed_count += row.removed_count;
    existing.row.increase_count += row.increase_count;
    existing.row.decrease_count += row.decrease_count;
  }

  return {
    rows: Array.from(grouped.values()).map((entry) => entry.row),
    aliasesByKey: new Map(
      Array.from(grouped.entries()).map(([key, entry]) => [key, Array.from(entry.aliases.values())]),
    ),
  };
}

function mergeHolderRows<
  T extends {
    investor_name: string;
    investor_type: string;
    local_foreign_code: "D" | "F" | "U";
    nationality: string;
    domicile: string;
    total_holding_shares: string;
    percentage: number;
    latest_change_type: "added" | "removed" | "increase" | "decrease" | null;
    previous_percentage: number | null;
    new_percentage: number | null;
    change_percentage: number | null;
  },
>(rows: T[]) {
  const grouped = new Map<string, T>();

  for (const row of rows) {
    const key = buildOwnershipInvestorNameKey(row.investor_name);
    const displayName = buildOwnershipInvestorDisplayName(row.investor_name);
    const existing = grouped.get(key);

    if (!existing) {
      grouped.set(key, {
        ...row,
        investor_name: displayName,
      });
      continue;
    }

    existing.investor_name = displayName;
    existing.investor_type = pickPreferredText([existing.investor_type, row.investor_type], "UNKNOWN");
    existing.local_foreign_code = pickScopeCode([existing.local_foreign_code, row.local_foreign_code]) ?? "U";
    existing.nationality = pickPreferredText([existing.nationality, row.nationality]);
    existing.domicile = pickPreferredText([existing.domicile, row.domicile]);
    existing.total_holding_shares = sumBigIntStrings([existing.total_holding_shares, row.total_holding_shares]);
    existing.percentage = normalizePercentageSum(existing.percentage + row.percentage);
    existing.previous_percentage =
      existing.previous_percentage === null && row.previous_percentage === null
        ? null
        : normalizePercentageSum((existing.previous_percentage ?? 0) + (row.previous_percentage ?? 0));
    existing.new_percentage =
      existing.new_percentage === null && row.new_percentage === null
        ? null
        : normalizePercentageSum((existing.new_percentage ?? 0) + (row.new_percentage ?? 0));
    existing.change_percentage =
      existing.change_percentage === null && row.change_percentage === null
        ? null
        : normalizePercentageSum((existing.change_percentage ?? 0) + (row.change_percentage ?? 0));
    existing.latest_change_type = resolveMergedChangeType({
      existing: existing.latest_change_type,
      incoming: row.latest_change_type,
      mergedDelta: existing.change_percentage,
    });
  }

  return Array.from(grouped.values());
}

function mergePortfolioRows<
  T extends {
    stock_symbol: string;
    issuer_name: string | null;
    stock_name: string | null;
    icon_url: string | null;
    sector: string | null;
    sub_sector: string | null;
    investor_name: string;
    investor_type: string | null;
    local_foreign_code: "D" | "F" | "U" | null;
    nationality: string | null;
    domicile: string | null;
    total_holding_shares: string;
    percentage: number;
    latest_change_type: "added" | "removed" | "increase" | "decrease" | null;
    previous_percentage: number | null;
    new_percentage: number | null;
    change_percentage: number | null;
    snapshot_date: string | null;
    previous_snapshot_date: string | null;
  },
>(rows: T[], investorDisplayName: string) {
  const grouped = new Map<string, T>();

  for (const row of rows) {
    const key = row.stock_symbol;
    const existing = grouped.get(key);

    if (!existing) {
      grouped.set(key, {
        ...row,
        investor_name: investorDisplayName,
      });
      continue;
    }

    existing.issuer_name = pickPreferredText([existing.issuer_name, row.issuer_name]) || null;
    existing.stock_name = pickPreferredText([existing.stock_name, row.stock_name]) || null;
    existing.icon_url = pickPreferredText([existing.icon_url, row.icon_url]) || null;
    existing.sector = pickPreferredText([existing.sector, row.sector]) || null;
    existing.sub_sector = pickPreferredText([existing.sub_sector, row.sub_sector]) || null;
    existing.investor_name = investorDisplayName;
    existing.investor_type = pickPreferredInvestorType([existing.investor_type, row.investor_type]);
    existing.local_foreign_code = pickScopeCode([existing.local_foreign_code, row.local_foreign_code]);
    existing.nationality = pickPreferredText([existing.nationality, row.nationality]) || null;
    existing.domicile = pickPreferredText([existing.domicile, row.domicile]) || null;
    existing.total_holding_shares = sumBigIntStrings([existing.total_holding_shares, row.total_holding_shares]);
    existing.percentage = normalizePercentageSum(existing.percentage + row.percentage);
    existing.previous_percentage =
      existing.previous_percentage === null && row.previous_percentage === null
        ? null
        : normalizePercentageSum((existing.previous_percentage ?? 0) + (row.previous_percentage ?? 0));
    existing.new_percentage =
      existing.new_percentage === null && row.new_percentage === null
        ? null
        : normalizePercentageSum((existing.new_percentage ?? 0) + (row.new_percentage ?? 0));
    existing.change_percentage =
      existing.change_percentage === null && row.change_percentage === null
        ? null
        : normalizePercentageSum((existing.change_percentage ?? 0) + (row.change_percentage ?? 0));
    existing.latest_change_type = resolveMergedChangeType({
      existing: existing.latest_change_type,
      incoming: row.latest_change_type,
      mergedDelta: existing.change_percentage,
    });
  }

  return Array.from(grouped.values()).sort(
    (left, right) =>
      right.percentage - left.percentage ||
      Number(right.total_holding_shares) - Number(left.total_holding_shares) ||
      left.stock_symbol.localeCompare(right.stock_symbol),
  );
}

function mergeTimelineRows<
  T extends {
    snapshot_date: string;
    stock_symbol: string;
    issuer_name: string;
    stock_name: string | null;
    icon_url: string | null;
    change_type: "added" | "removed" | "increase" | "decrease";
    previous_percentage: number;
    new_percentage: number;
    change_percentage: number;
    previous_total_holding_shares: string;
    new_total_holding_shares: string;
    change_total_holding_shares: string;
  },
>(rows: T[]) {
  const grouped = new Map<string, T>();

  for (const row of rows) {
    const key = `${row.snapshot_date}_${row.stock_symbol}`;
    const existing = grouped.get(key);

    if (!existing) {
      grouped.set(key, { ...row });
      continue;
    }

    existing.issuer_name = pickPreferredText([existing.issuer_name, row.issuer_name], existing.stock_symbol);
    existing.stock_name = pickPreferredText([existing.stock_name, row.stock_name]) || null;
    existing.icon_url = pickPreferredText([existing.icon_url, row.icon_url]) || null;
    existing.previous_percentage = normalizePercentageSum(existing.previous_percentage + row.previous_percentage);
    existing.new_percentage = normalizePercentageSum(existing.new_percentage + row.new_percentage);
    existing.change_percentage = normalizePercentageSum(existing.change_percentage + row.change_percentage);
    existing.previous_total_holding_shares = sumBigIntStrings([
      existing.previous_total_holding_shares,
      row.previous_total_holding_shares,
    ]);
    existing.new_total_holding_shares = sumBigIntStrings([
      existing.new_total_holding_shares,
      row.new_total_holding_shares,
    ]);
    existing.change_total_holding_shares = sumBigIntStrings([
      existing.change_total_holding_shares,
      row.change_total_holding_shares,
    ]);
    existing.change_type =
      resolveMergedChangeType({
        existing: existing.change_type,
        incoming: row.change_type,
        mergedDelta: existing.change_percentage,
      }) ?? existing.change_type;
  }

  return Array.from(grouped.values()).sort(
    (left, right) =>
      right.snapshot_date.localeCompare(left.snapshot_date) ||
      Math.abs(right.change_percentage) - Math.abs(left.change_percentage) ||
      left.stock_symbol.localeCompare(right.stock_symbol),
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim() ?? "";
  const requestedSymbol = searchParams.get("symbol")?.trim().toUpperCase() ?? "";
  const investorQuery = searchParams.get("investorQ")?.trim() ?? "";
  const requestedInvestor = searchParams.get("investor")?.trim() ?? "";
  const limit = Math.min(Math.max(Number(searchParams.get("limit") ?? "320"), 1), 800);

  const executor = createPostgresExecutor();
  const repository = createOwnershipReadRepository(executor);

  const [screener, rawInvestorOverview] = await Promise.all([
    repository.listLatestSnapshotOverview({
      query,
      limit,
    }),
    repository.listInvestorOverview({
      query: investorQuery,
      limit: 240,
    }),
  ]);

  const { rows: investorOverview, aliasesByKey } = groupInvestorOverviewRows(rawInvestorOverview);

  if (screener.length === 0 && investorOverview.length === 0) {
    return Response.json({
      snapshotDate: null,
      screener: [],
      investors: [],
      selectedSymbol: null,
      selectedInvestor: null,
      detail: null,
      investorDetail: null,
    });
  }

  let selectedSymbol = requestedSymbol;
  if (!selectedSymbol || !screener.some((row) => row.symbol === selectedSymbol)) {
    selectedSymbol = screener[0]?.symbol ?? "";
  }

  let selectedInvestor = requestedInvestor || (investorOverview[0]?.investor_name ?? "");

  const selectedInvestorKey = selectedInvestor ? buildOwnershipInvestorNameKey(selectedInvestor) : "";
  const selectedInvestorAliases = selectedInvestorKey
    ? aliasesByKey.get(selectedInvestorKey) ??
      rawInvestorOverview
        .filter((row) => buildOwnershipInvestorNameKey(row.investor_name) === selectedInvestorKey)
        .map((row) => row.investor_name)
    : [];

  const [holdersResult, portfolioGroups, timelineGroups] = await Promise.all([
    selectedSymbol ? repository.getLatestHoldersBySymbol(selectedSymbol) : Promise.resolve([]),
    selectedInvestorAliases.length > 0
      ? Promise.all(
          Array.from(new Set(selectedInvestorAliases)).map((investorAlias) =>
            repository.getInvestorCurrentPortfolio(investorAlias),
          ),
        )
      : Promise.resolve([]),
    selectedInvestorAliases.length > 0
      ? Promise.all(
          Array.from(new Set(selectedInvestorAliases)).map((investorAlias) =>
            repository.getInvestorTimeline({
              investorName: investorAlias,
              limit: 160,
            }),
          ),
        )
      : Promise.resolve([]),
  ]);

  let holders = mergeHolderRows(holdersResult);
  let portfolio = mergePortfolioRows(portfolioGroups.flat(), buildOwnershipInvestorDisplayName(selectedInvestor));
  let timeline = mergeTimelineRows(timelineGroups.flat());

  if (holders.length === 0 && screener[0]?.symbol && screener[0].symbol !== selectedSymbol) {
    selectedSymbol = screener[0].symbol;
    holders = mergeHolderRows(await repository.getLatestHoldersBySymbol(selectedSymbol));
  }

  if (
    portfolio.length === 0 &&
    timeline.length === 0 &&
    investorOverview[0]?.investor_name &&
    investorOverview[0].investor_name !== selectedInvestor
  ) {
    selectedInvestor = investorOverview[0].investor_name;
    const fallbackAliases = aliasesByKey.get(buildOwnershipInvestorNameKey(selectedInvestor)) ?? [selectedInvestor];
    const [nextPortfolioGroups, nextTimelineGroups] = await Promise.all([
      Promise.all(
        Array.from(new Set(fallbackAliases)).map((investorAlias) =>
          repository.getInvestorCurrentPortfolio(investorAlias),
        ),
      ),
      Promise.all(
        Array.from(new Set(fallbackAliases)).map((investorAlias) =>
          repository.getInvestorTimeline({
            investorName: investorAlias,
            limit: 160,
          }),
        ),
      ),
    ]);
    portfolio = mergePortfolioRows(nextPortfolioGroups.flat(), buildOwnershipInvestorDisplayName(selectedInvestor));
    timeline = mergeTimelineRows(nextTimelineGroups.flat());
  }

  selectedInvestor = selectedInvestor
    ? buildOwnershipInvestorDisplayName(selectedInvestor)
    : "";

  const primaryRow = screener.find((row) => row.symbol === selectedSymbol) ?? screener[0];
  const trackedPercentage = sumPercentages(holders.map((holder) => holder.percentage));
  const foreignPercentage = sumPercentages(
    holders.filter((holder) => holder.local_foreign_code === "F").map((holder) => holder.percentage),
  );
  const domesticPercentage = sumPercentages(
    holders.filter((holder) => holder.local_foreign_code === "D").map((holder) => holder.percentage),
  );
  const unknownPercentage = sumPercentages(
    holders.filter((holder) => holder.local_foreign_code === "U").map((holder) => holder.percentage),
  );
  const topHolderPercentage = holders[0]?.percentage ?? 0;
  const top3Percentage = sumPercentages(holders.slice(0, 3).map((holder) => holder.percentage));
  const top5Percentage = sumPercentages(holders.slice(0, 5).map((holder) => holder.percentage));
  const majorHolderCount = holders.filter((holder) => holder.percentage >= 5).length;

  const topHolderChart = holders.slice(0, 10).map((holder) => ({
    investorName: holder.investor_name,
    percentage: holder.percentage,
    totalHoldingShares: holder.total_holding_shares,
    localForeignCode: holder.local_foreign_code,
  }));

  const trackedResidualPercentage = Math.max(
    0,
    Number((trackedPercentage - sumPercentages(topHolderChart.map((item) => item.percentage))).toFixed(6)),
  );

  if (trackedResidualPercentage > 0) {
    topHolderChart.push({
      investorName: "Others >1%",
      percentage: trackedResidualPercentage,
      totalHoldingShares: "0",
      localForeignCode: "U",
    });
  }

  const composition = [
    { label: "Foreign", percentage: foreignPercentage },
    { label: "Domestic", percentage: domesticPercentage },
    { label: "Unknown", percentage: unknownPercentage },
  ].filter((item) => item.percentage > 0);

  const investorSummary =
    investorOverview.find(
      (row) => buildOwnershipInvestorNameKey(row.investor_name) === buildOwnershipInvestorNameKey(selectedInvestor),
    ) ?? null;
  const investorCurrentPercentage = sumPercentages(portfolio.map((row) => row.percentage));
  const investorLargestPosition = portfolio[0]?.percentage ?? 0;
  const investorLatestSnapshotDate = portfolio[0]?.snapshot_date ?? primaryRow?.snapshot_date ?? null;
  const investorForeignPositionsCount = portfolio.filter((row) => row.local_foreign_code === "F").length;
  const investorDomesticPositionsCount = portfolio.filter((row) => row.local_foreign_code === "D").length;
  const investorSyntheticSummary =
    selectedInvestor && !investorSummary && (portfolio.length > 0 || timeline.length > 0)
      ? {
          investor_name: buildOwnershipInvestorDisplayName(selectedInvestor),
          investor_type: portfolio[0]?.investor_type ?? null,
          current_positions_count: portfolio.length,
          major_positions_count: portfolio.filter((row) => row.percentage >= 5).length,
          total_current_percentage: investorCurrentPercentage,
          largest_position_percentage: investorLargestPosition,
          foreign_positions_count: investorForeignPositionsCount,
          domestic_positions_count: investorDomesticPositionsCount,
          last_activity_date: timeline[0]?.snapshot_date ?? null,
          added_count: timeline.filter((row) => row.change_type === "added").length,
          removed_count: timeline.filter((row) => row.change_type === "removed").length,
          increase_count: timeline.filter((row) => row.change_type === "increase").length,
          decrease_count: timeline.filter((row) => row.change_type === "decrease").length,
        }
      : null;
  const investors = investorSyntheticSummary
    ? [investorSyntheticSummary, ...investorOverview]
    : investorOverview;

  return Response.json({
    snapshotDate: primaryRow?.snapshot_date ?? investorLatestSnapshotDate,
    screener,
    investors,
    selectedSymbol,
    selectedInvestor,
    detail: primaryRow
      ? {
          symbol: primaryRow.symbol,
          issuerName: primaryRow.issuer_name,
          stockName: primaryRow.stock_name,
          iconUrl: primaryRow.icon_url,
          sector: primaryRow.sector,
          subSector: primaryRow.sub_sector,
          snapshotDate: primaryRow.snapshot_date,
          summary: {
            holderCount: holders.length,
            majorHolderCount,
            trackedPercentage,
            foreignPercentage,
            domesticPercentage,
            unknownPercentage,
            topHolderPercentage,
            top3Percentage,
            top5Percentage,
          },
          chart: {
            topHolders: topHolderChart,
            composition,
          },
          holders,
        }
      : null,
    investorDetail: selectedInvestor
      ? {
          investorName: selectedInvestor,
          snapshotDate: investorLatestSnapshotDate,
          summary: {
            positionsCount: portfolio.length,
            majorPositionsCount:
              investorSummary?.major_positions_count ?? portfolio.filter((row) => row.percentage >= 5).length,
            totalCurrentPercentage:
              investorSummary?.total_current_percentage ?? investorCurrentPercentage,
            largestPositionPercentage:
              investorSummary?.largest_position_percentage ?? investorLargestPosition,
            addedCount: investorSummary?.added_count ?? investorSyntheticSummary?.added_count ?? 0,
            removedCount: investorSummary?.removed_count ?? investorSyntheticSummary?.removed_count ?? 0,
            increaseCount:
              investorSummary?.increase_count ?? investorSyntheticSummary?.increase_count ?? 0,
            decreaseCount:
              investorSummary?.decrease_count ?? investorSyntheticSummary?.decrease_count ?? 0,
            foreignPositionsCount:
              investorSummary?.foreign_positions_count ??
              investorSyntheticSummary?.foreign_positions_count ??
              0,
            domesticPositionsCount:
              investorSummary?.domestic_positions_count ??
              investorSyntheticSummary?.domestic_positions_count ??
              0,
            lastActivityDate: investorSummary?.last_activity_date ?? timeline[0]?.snapshot_date ?? null,
          },
          portfolio,
          timeline,
        }
      : null,
  });
}
