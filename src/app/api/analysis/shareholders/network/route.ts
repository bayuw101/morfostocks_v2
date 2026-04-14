import { createOwnershipReadRepository } from "@/features/data-platform/repositories/ownership-read-repository";
import { createPostgresExecutor } from "@/features/data-platform/runtime";
import {
  buildOwnershipInvestorDisplayName,
  buildOwnershipInvestorNameKey,
} from "@/features/ownership/ownership-investor-key";

export const dynamic = "force-dynamic";

type GraphNode = {
  id: string;
  type: "stock" | "investor";
  label: string;
  depth: number;
  percentage?: number;
  investorType?: string;
  localForeignCode?: "D" | "F" | "U";
  iconUrl?: string | null;
  stockName?: string | null;
};

type GraphLink = {
  source: string;
  target: string;
  depth: number;
  width: number;
  percentage: number;
  totalHoldingShares: string;
};

function createWidth(percentage: number, depth: number) {
  const divisor = depth === 1 ? 4 : 7;
  return Math.max(depth === 1 ? 1.8 : 1.1, percentage / divisor);
}

function sumBigIntStrings(values: string[]) {
  return values.reduce((total, value) => total + BigInt(value || "0"), BigInt(0)).toString();
}

function mergeInvestorRows<
  T extends {
    investor_name: string;
    investor_type: string;
    local_foreign_code: "D" | "F" | "U";
    nationality: string;
    domicile: string;
    percentage: number;
    total_holding_shares: string;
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
    existing.row.percentage = Number((existing.row.percentage + row.percentage).toFixed(6));
    existing.row.total_holding_shares = sumBigIntStrings([
      existing.row.total_holding_shares,
      row.total_holding_shares,
    ]);

    if (existing.row.investor_type === "UNKNOWN" && row.investor_type !== "UNKNOWN") {
      existing.row.investor_type = row.investor_type;
    }

    if (!existing.row.nationality && row.nationality) {
      existing.row.nationality = row.nationality;
    }

    if (!existing.row.domicile && row.domicile) {
      existing.row.domicile = row.domicile;
    }

    if (existing.row.local_foreign_code === "U" && row.local_foreign_code !== "U") {
      existing.row.local_foreign_code = row.local_foreign_code;
    }
  }

  return Array.from(grouped.entries()).map(([key, entry]) => ({
    key,
    aliases: Array.from(entry.aliases.values()),
    row: entry.row,
  }));
}

function mergeStockRows<
  T extends {
    stock_symbol: string;
    issuer_name: string;
    stock_name: string | null;
    icon_url: string | null;
    sector: string | null;
    sub_sector: string | null;
    percentage: number;
    total_holding_shares: string;
  },
>(rows: T[]) {
  const grouped = new Map<string, T>();

  for (const row of rows) {
    const existing = grouped.get(row.stock_symbol);

    if (!existing) {
      grouped.set(row.stock_symbol, { ...row });
      continue;
    }

    existing.percentage = Number((existing.percentage + row.percentage).toFixed(6));
    existing.total_holding_shares = sumBigIntStrings([
      existing.total_holding_shares,
      row.total_holding_shares,
    ]);

    if (!existing.issuer_name && row.issuer_name) {
      existing.issuer_name = row.issuer_name;
    }
    if (!existing.stock_name && row.stock_name) {
      existing.stock_name = row.stock_name;
    }
    if (!existing.icon_url && row.icon_url) {
      existing.icon_url = row.icon_url;
    }
    if (!existing.sector && row.sector) {
      existing.sector = row.sector;
    }
    if (!existing.sub_sector && row.sub_sector) {
      existing.sub_sector = row.sub_sector;
    }
  }

  return Array.from(grouped.values()).sort(
    (left, right) =>
      right.percentage - left.percentage ||
      Number(right.total_holding_shares) - Number(left.total_holding_shares) ||
      left.stock_symbol.localeCompare(right.stock_symbol),
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const requestedSymbol = searchParams.get("symbol")?.trim().toUpperCase() ?? "";
  const requestedInvestor = searchParams.get("investor")?.trim() ?? "";

  if (!requestedSymbol && !requestedInvestor) {
    return Response.json(
      { error: "Provide ?symbol= or ?investor= parameter" },
      { status: 400 },
    );
  }

  const repository = createOwnershipReadRepository(createPostgresExecutor());
  const nodes: GraphNode[] = [];
  const links: GraphLink[] = [];
  const nodeIds = new Set<string>();

  if (requestedSymbol) {
    const centerNodeId = `stock:${requestedSymbol}`;
    nodes.push({
      id: centerNodeId,
      type: "stock",
      label: requestedSymbol,
      depth: 0,
    });
    nodeIds.add(centerNodeId);

    const rawHolders = await repository.listLatestNetworkInvestorsBySymbol({
      symbol: requestedSymbol,
      limit: 10,
    });
    const holders = mergeInvestorRows(rawHolders);

    const secondaryGroups = await Promise.all(
      holders.map((group) =>
        Promise.all(
          group.aliases.map((investorAlias) =>
            repository.listLatestNetworkStocksByInvestor({
              investorName: investorAlias,
              limit: 4,
              excludeSymbol: requestedSymbol,
            }),
          ),
        ).then((rows) => mergeStockRows(rows.flat())),
      ),
    );

    holders.forEach((group, index) => {
      const row = group.row;
      const investorId = `investor:${row.investor_name}`;

      if (!nodeIds.has(investorId)) {
        nodes.push({
          id: investorId,
          type: "investor",
          label: row.investor_name,
          depth: 1,
          percentage: row.percentage,
          investorType: row.investor_type,
          localForeignCode: row.local_foreign_code,
        });
        nodeIds.add(investorId);
      }

      links.push({
        source: centerNodeId,
        target: investorId,
        depth: 1,
        width: createWidth(row.percentage, 1),
        percentage: row.percentage,
        totalHoldingShares: row.total_holding_shares,
      });

      secondaryGroups[index]?.forEach((stockRow) => {
        const stockId = `stock:${stockRow.stock_symbol}`;

        if (!nodeIds.has(stockId)) {
          nodes.push({
            id: stockId,
            type: "stock",
            label: stockRow.stock_symbol,
            depth: 2,
            percentage: stockRow.percentage,
            iconUrl: stockRow.icon_url,
            stockName: stockRow.stock_name,
          });
          nodeIds.add(stockId);
        }

        if (!links.some((link) => link.source === investorId && link.target === stockId)) {
          links.push({
            source: investorId,
            target: stockId,
            depth: 2,
            width: createWidth(stockRow.percentage, 2),
            percentage: stockRow.percentage,
            totalHoldingShares: stockRow.total_holding_shares,
          });
        }
      });
    });

    return Response.json({
      center: centerNodeId,
      mode: "symbol",
      nodes,
      links,
    });
  }

  const requestedInvestorKey = buildOwnershipInvestorNameKey(requestedInvestor);
  const canonicalInvestorName = buildOwnershipInvestorDisplayName(requestedInvestor);
  const centerNodeId = `investor:${canonicalInvestorName}`;
  nodes.push({
    id: centerNodeId,
    type: "investor",
    label: canonicalInvestorName,
    depth: 0,
  });
  nodeIds.add(centerNodeId);

  const matchingAliases = (
    await repository.listInvestorOverview({
      query: requestedInvestor,
      limit: 120,
    })
  )
    .filter((row) => buildOwnershipInvestorNameKey(row.investor_name) === requestedInvestorKey)
    .map((row) => row.investor_name);

  const centerAliases = Array.from(new Set(matchingAliases.length > 0 ? matchingAliases : [requestedInvestor]));
  const rawPortfolioGroups = await Promise.all(
    centerAliases.map((investorAlias) =>
      repository.listLatestNetworkStocksByInvestor({
        investorName: investorAlias,
        limit: 10,
      }),
    ),
  );
  const portfolio = mergeStockRows(rawPortfolioGroups.flat());

  const secondaryGroups = await Promise.all(
    portfolio.map((row) =>
      repository
        .listLatestNetworkInvestorsBySymbol({
          symbol: row.stock_symbol,
          limit: 6,
        })
        .then((rows) =>
          mergeInvestorRows(rows).filter((group) => group.key !== requestedInvestorKey),
        ),
    ),
  );

  portfolio.forEach((row, index) => {
    const stockId = `stock:${row.stock_symbol}`;

    if (!nodeIds.has(stockId)) {
      nodes.push({
        id: stockId,
        type: "stock",
        label: row.stock_symbol,
        depth: 1,
        percentage: row.percentage,
        iconUrl: row.icon_url,
        stockName: row.stock_name,
      });
      nodeIds.add(stockId);
    }

    links.push({
      source: centerNodeId,
      target: stockId,
      depth: 1,
      width: createWidth(row.percentage, 1),
      percentage: row.percentage,
      totalHoldingShares: row.total_holding_shares,
    });

    secondaryGroups[index]?.forEach((group) => {
      const holderRow = group.row;
      const investorId = `investor:${holderRow.investor_name}`;

      if (!nodeIds.has(investorId)) {
        nodes.push({
          id: investorId,
          type: "investor",
          label: holderRow.investor_name,
          depth: 2,
          percentage: holderRow.percentage,
          investorType: holderRow.investor_type,
          localForeignCode: holderRow.local_foreign_code,
        });
        nodeIds.add(investorId);
      }

      if (!links.some((link) => link.source === stockId && link.target === investorId)) {
        links.push({
          source: stockId,
          target: investorId,
          depth: 2,
          width: createWidth(holderRow.percentage, 2),
          percentage: holderRow.percentage,
          totalHoldingShares: holderRow.total_holding_shares,
        });
      }
    });
  });

  return Response.json({
    center: centerNodeId,
    mode: "investor",
    nodes,
    links,
  });
}
