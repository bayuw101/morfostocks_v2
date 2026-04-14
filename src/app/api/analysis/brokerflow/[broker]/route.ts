import { createPostgresExecutor, createRuntimeRepositories } from "@/features/data-platform/runtime";
import {
  deriveOwnershipShareBase,
  estimateOwnershipPercentage,
  type OwnershipShareBase,
} from "@/features/brokerflow/ownership-estimator";
import type {
  BrokerflowBrokerDetailDay,
  BrokerflowBrokerDetailResponse,
  BrokerflowBrokerDetailStock,
  BrokerflowDirection,
} from "@/features/brokerflow/types";
import { parseSymbolsInput } from "@/features/collectors/shared/collector-ui";

async function loadOwnershipShareBases(symbols: string[]) {
  if (symbols.length === 0) return new Map<string, OwnershipShareBase>();

  const executor = createPostgresExecutor();
  const rows = await executor.query<{ stock_symbol: string; stats_json: unknown }>({
    text: `
      SELECT stock_symbol, stats_json
      FROM market.fundamental_stats_current
      WHERE stock_symbol = ANY($1::text[])
    `,
    values: [symbols],
  });

  const map = new Map<string, OwnershipShareBase>();
  for (const row of rows) {
    const shareBase = deriveOwnershipShareBase(row.stats_json);
    if (shareBase.ownershipBaseShares !== null) {
      map.set(row.stock_symbol, shareBase);
    }
  }
  return map;
}

export const dynamic = "force-dynamic";

type MetadataRow = {
  key: string;
  name: string | null;
};

type BrokerRow = {
  code: string;
  name: string | null;
};

function toDirection(value: string): BrokerflowDirection {
  const numericValue = Number(value);
  if (numericValue > 0) {
    return "BUY";
  }
  if (numericValue < 0) {
    return "SELL";
  }
  return "NEUTRAL";
}

async function loadStockNames(symbols: string[]) {
  if (symbols.length === 0) {
    return new Map<string, string | null>();
  }

  const executor = createPostgresExecutor();
  const rows = await executor.query<MetadataRow>({
    text: `
      SELECT
        symbol AS key,
        NULLIF(TRIM(COALESCE(name, '')), '') AS name
      FROM app.stocks
      WHERE symbol = ANY($1::text[])
    `,
    values: [symbols],
  });

  return new Map(rows.map((row) => [row.key, row.name]));
}

async function loadBrokerMetadata(code: string) {
  const executor = createPostgresExecutor();
  const rows = await executor.query<BrokerRow>({
    text: `
      SELECT
        code,
        NULLIF(TRIM(COALESCE(name, '')), '') AS name
      FROM app.brokers
      WHERE code = $1
      LIMIT 1
    `,
    values: [code],
  });

  return rows.at(0) ?? { code, name: null };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ broker: string }> },
) {
  const { searchParams } = new URL(request.url);
  const { broker } = await context.params;
  const brokerCode = broker.trim().toUpperCase();
  const from = searchParams.get("from")?.trim() || undefined;
  const to = searchParams.get("to")?.trim() || undefined;
  const investorScope = (searchParams.get("investorScope")?.trim() || "all") as
    | "all"
    | "foreign"
    | "local";
  const limit = Math.min(Math.max(Number(searchParams.get("limit") ?? "40"), 1), 200);
  const stockSymbols = parseSymbolsInput(searchParams.get("stockSymbols") ?? "");

  const repositories = createRuntimeRepositories();
  const pointRows = await repositories.brokerFlowRead.getBrokerDailyRows({
    brokerCode,
    from,
    to,
    investorScope,
    stockSymbols,
    limit,
  });

  const uniqueSymbols = Array.from(new Set(pointRows.map((row) => row.stock_symbol)));
  const availableDates = Array.from(new Set(pointRows.map((row) => row.trade_date))).sort(
    (left, right) => left.localeCompare(right),
  );
  const [stockNames, brokerMetadata, priceChanges, ownershipShareBases] = await Promise.all([
    loadStockNames(uniqueSymbols),
    loadBrokerMetadata(brokerCode),
    repositories.ohlcRead.getWindowPriceChanges({
      symbols: uniqueSymbols,
      from,
      to,
    }),
    loadOwnershipShareBases(uniqueSymbols),
  ]);

  const priceChangeMap = new Map(
    priceChanges.map((pc) => [pc.stock_symbol, pc.change_percentage])
  );

  const stockMap = new Map<string, BrokerflowBrokerDetailStock>();

  for (const point of pointRows) {
    let currentStock = stockMap.get(point.stock_symbol);
    if (!currentStock) {
      currentStock = {
        symbol: point.stock_symbol,
        name: stockNames.get(point.stock_symbol) ?? null,
        totalNetValue: point.total_net_value,
        totalNetLot: "0",
        changePercentage: priceChangeMap.get(point.stock_symbol) ?? null,
        estimatedOwnershipPercentage: null,
        direction: toDirection(point.total_net_value),
        series: [],
      };
      stockMap.set(point.stock_symbol, currentStock);
    }

    const previousCumulative = currentStock.series.at(-1)?.cumulativeNetValue;
    const nextCumulative = String(
      BigInt(previousCumulative ?? "0") + BigInt(point.daily_net_value),
    );
    const previousCumulativeLot = currentStock.series.at(-1)?.cumulativeNetLot;
    const nextCumulativeLot = String(
      BigInt(previousCumulativeLot ?? "0") + BigInt(point.daily_net_lot),
    );

    const ownershipBaseShares =
      ownershipShareBases.get(point.stock_symbol)?.ownershipBaseShares ?? null;
    const ownershipChangePercentage = estimateOwnershipPercentage(
      point.daily_net_lot,
      ownershipBaseShares,
    );

    const day: BrokerflowBrokerDetailDay = {
      date: point.trade_date,
      buyValue: point.daily_buy_value,
      buyLot: point.daily_buy_lot,
      sellValue: point.daily_sell_value,
      sellLot: point.daily_sell_lot,
      netValue: point.daily_net_value,
      netLot: point.daily_net_lot,
      cumulativeNetValue: nextCumulative,
      cumulativeNetLot: nextCumulativeLot,
      ownershipChangePercentage,
    };

    currentStock.series.push(day);
  }

  const stocks = Array.from(stockMap.values()).map((stock) => {
    // Determine the total net lot across all days
    const latestCumulativeLot = stock.series.at(-1)?.cumulativeNetLot ?? "0";
    stock.totalNetLot = latestCumulativeLot;
    
    const ownershipBaseShares =
      ownershipShareBases.get(stock.symbol)?.ownershipBaseShares ?? null;
    stock.estimatedOwnershipPercentage = estimateOwnershipPercentage(
      latestCumulativeLot,
      ownershipBaseShares,
    );

    return stock;
  }).sort((left, right) => {
    const difference =
      Math.abs(Number(right.totalNetValue)) - Math.abs(Number(left.totalNetValue));
    if (difference !== 0) {
      return difference;
    }

    return left.symbol.localeCompare(right.symbol);
  });

  const totalNetValue = stocks
    .reduce((sum, stock) => sum + BigInt(stock.totalNetValue), BigInt(0))
    .toString();

  const response: BrokerflowBrokerDetailResponse = {
    success: true,
    broker: {
      code: brokerMetadata.code,
      name: brokerMetadata.name,
    },
    investorScope,
    requestedWindow: {
      from: from ?? null,
      to: to ?? null,
    },
    availableDates,
    summary: {
      stocks: stocks.length,
      totalNetValue,
    },
    stocks,
  };

  return Response.json(response);
}
