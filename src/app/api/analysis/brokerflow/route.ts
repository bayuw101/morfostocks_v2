import { createPostgresExecutor, createRuntimeRepositories } from "@/features/data-platform/runtime";
import {
  calculateRebasedCumulativeLots,
  calculateRebasedEndingLot,
  deriveOwnershipShareBase,
  estimateOwnershipPercentage,
  estimateTransactionLotSharePercentage,
  type OwnershipShareBase,
} from "@/features/brokerflow/ownership-estimator";
import { resolveBrokerflowFrequencySignal } from "@/features/brokerflow/frequency-direction";
import type {
  BrokerflowDirection,
  BrokerflowMatrixResponse,
  BrokerflowMatrixRow,
} from "@/features/brokerflow/types";
import { parseSymbolsInput } from "@/features/collectors/shared/collector-ui";

export const dynamic = "force-dynamic";

type MetadataRow = {
  key: string;
  name: string | null;
};

type StockMetadataRow = {
  symbol: string;
  name: string | null;
  icon_url: string | null;
};

type BrokerflowSortMetric = "value" | "ownership" | "transaction" | "accumulation";

type MutableBrokerflowMatrixRow = BrokerflowMatrixRow & {
  __dailyNetLots: Map<string, string>;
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

function toSortMetric(input: string | null): BrokerflowSortMetric {
  if (input === "ownership") {
    return "ownership";
  }

  if (input === "transaction") {
    return "transaction";
  }

  if (input === "accumulation") {
    return "accumulation";
  }

  return "value";
}

function getOwnershipSortValue(value: number | null) {
  return value ?? Number.NEGATIVE_INFINITY;
}

function getTransactionSortValue(value: number | null) {
  return value ?? Number.NEGATIVE_INFINITY;
}

function getAccumulationSortValue(value: number | null) {
  return value ?? Number.NEGATIVE_INFINITY;
}

async function loadOwnershipShareBases(symbols: string[]) {
  if (symbols.length === 0) {
    return new Map<string, OwnershipShareBase>();
  }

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

async function loadMetadataMap(params: {
  table: "app.brokers" | "app.stocks";
  keyColumn: "code" | "symbol";
  keys: string[];
}) {
  if (params.keys.length === 0) {
    return new Map<string, string | null>();
  }

  const executor = createPostgresExecutor();
  const rows = await executor.query<MetadataRow>({
    text: `
      SELECT
        ${params.keyColumn} AS key,
        NULLIF(TRIM(COALESCE(name, '')), '') AS name
      FROM ${params.table}
      WHERE ${params.keyColumn} = ANY($1::text[])
    `,
    values: [params.keys],
  });

  return new Map(rows.map((row) => [row.key, row.name]));
}

async function loadStockMetadataMap(symbols: string[]) {
  if (symbols.length === 0) {
    return new Map<string, { name: string | null; iconUrl: string | null }>();
  }

  const executor = createPostgresExecutor();
  const rows = await executor.query<StockMetadataRow>({
    text: `
      SELECT
        symbol,
        NULLIF(TRIM(COALESCE(name, '')), '') AS name,
        NULLIF(TRIM(COALESCE(icon_url, '')), '') AS icon_url
      FROM app.stocks
      WHERE symbol = ANY($1::text[])
    `,
    values: [symbols],
  });

  return new Map(
    rows.map((row) => [
      row.symbol,
      {
        name: row.name,
        iconUrl: row.icon_url,
      },
    ]),
  );
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from")?.trim() || undefined;
  const to = searchParams.get("to")?.trim() || undefined;
  const investorScope = (searchParams.get("investorScope")?.trim() || "all") as
    | "all"
    | "foreign"
    | "local";
  const groupByStock = searchParams.get("groupByStock") === "true";
  const includePriceChange = searchParams.get("includePriceChange") === "true";
  const sortMetric = toSortMetric(searchParams.get("sortMetric"));
  const limit = Math.min(Math.max(Number(searchParams.get("limit") ?? "200"), 1), 1500);
  const brokerCodes = parseSymbolsInput(searchParams.get("brokerCodes") ?? "");
  const stockSymbols = parseSymbolsInput(searchParams.get("stockSymbols") ?? "");

  const repositories = createRuntimeRepositories();
  const [availableDates, matchedRows] = await Promise.all([
    repositories.brokerFlowRead.listAvailableDates({ from, to, limit: 260 }),
    repositories.brokerFlowRead.countMatrixRows({
      from,
      to,
      investorScope,
      groupByStock,
      brokerCodes,
      stockSymbols,
    }),
  ]);

  let pointRows =
    sortMetric === "value"
      ? await repositories.brokerFlowRead.getMatrixRows({
          from,
          to,
          investorScope,
          groupByStock,
          brokerCodes,
          stockSymbols,
          limit,
        })
      : [];

  let ownershipShareBases =
    sortMetric === "ownership" || sortMetric === "transaction" || sortMetric === "accumulation"
      ? await loadOwnershipShareBases(stockSymbols)
      : new Map<string, OwnershipShareBase>();

  if (sortMetric === "accumulation") {
    const accumulationRows = await repositories.brokerFlowRead.getMatrixAccumulationTotals({
      from,
      to,
      investorScope,
      groupByStock,
      brokerCodes,
      stockSymbols,
    });

    const ownershipSymbols = Array.from(new Set(accumulationRows.map((row) => row.stock_symbol)));
    ownershipShareBases = await loadOwnershipShareBases(ownershipSymbols);

    const rankedRows = accumulationRows
      .map((row) => ({
        ...row,
        cumulativeAccumulationOwnershipPercentage: estimateOwnershipPercentage(
          calculateRebasedEndingLot(row.total_net_lot, row.lowest_cumulative_net_lot),
          ownershipShareBases.get(row.stock_symbol)?.ownershipBaseShares ?? null,
        ),
      }))
      .sort((left, right) => {
        const accumulationDifference =
          getAccumulationSortValue(right.cumulativeAccumulationOwnershipPercentage) -
          getAccumulationSortValue(left.cumulativeAccumulationOwnershipPercentage);
        if (accumulationDifference !== 0) {
          return accumulationDifference;
        }

        const netDifference = Number(right.total_net_value) - Number(left.total_net_value);
        if (netDifference !== 0) {
          return netDifference;
        }

        if (left.stock_symbol !== right.stock_symbol) {
          return left.stock_symbol.localeCompare(right.stock_symbol);
        }

        return left.broker_code.localeCompare(right.broker_code);
      })
      .slice(0, limit);

    pointRows =
      rankedRows.length === 0
        ? []
        : await repositories.brokerFlowRead.getMatrixRowsForSelection({
            from,
            to,
            investorScope,
            groupByStock,
            brokerCodes,
            stockSymbols: groupByStock
              ? rankedRows.map((row) => row.stock_symbol)
              : undefined,
            pairs: groupByStock
              ? undefined
              : rankedRows.map((row) => ({
                  brokerCode: row.broker_code,
                  stockSymbol: row.stock_symbol,
                })),
          });
  } else if (sortMetric === "ownership" || sortMetric === "transaction") {
    const totalRows = await repositories.brokerFlowRead.getMatrixTotals({
      from,
      to,
      investorScope,
      groupByStock,
      brokerCodes,
      stockSymbols,
    });

    const ownershipSymbols = Array.from(new Set(totalRows.map((row) => row.stock_symbol)));
    ownershipShareBases = await loadOwnershipShareBases(ownershipSymbols);
    const dailyLotVolumes = await repositories.ohlcRead.getDailyLotVolumes({
      symbols: ownershipSymbols,
      from,
      to,
    });
    const totalMarketLotBySymbol = dailyLotVolumes.reduce((map, row) => {
      map.set(row.stock_symbol, (map.get(row.stock_symbol) ?? 0) + row.market_lot);
      return map;
    }, new Map<string, number>());

    const rankedRows = totalRows
      .map((row) => ({
        ...row,
        cumulativeOwnershipPercentage: estimateOwnershipPercentage(
          row.total_net_lot,
          ownershipShareBases.get(row.stock_symbol)?.ownershipBaseShares ?? null,
        ),
        cumulativeTransactionLotSharePercentage: estimateTransactionLotSharePercentage(
          row.total_net_lot,
          totalMarketLotBySymbol.get(row.stock_symbol) ?? null,
        ),
      }))
      .sort((left, right) => {
        if (sortMetric === "ownership") {
          const ownershipDifference =
            getOwnershipSortValue(right.cumulativeOwnershipPercentage) -
            getOwnershipSortValue(left.cumulativeOwnershipPercentage);
          if (ownershipDifference !== 0) {
            return ownershipDifference;
          }
        }

        if (sortMetric === "transaction") {
          const transactionDifference =
            getTransactionSortValue(right.cumulativeTransactionLotSharePercentage) -
            getTransactionSortValue(left.cumulativeTransactionLotSharePercentage);
          if (transactionDifference !== 0) {
            return transactionDifference;
          }
        }

        const netDifference = Number(right.total_net_value) - Number(left.total_net_value);
        if (netDifference !== 0) {
          return netDifference;
        }

        if (left.stock_symbol !== right.stock_symbol) {
          return left.stock_symbol.localeCompare(right.stock_symbol);
        }

        return left.broker_code.localeCompare(right.broker_code);
      })
      .slice(0, limit);

    pointRows =
      rankedRows.length === 0
        ? []
        : await repositories.brokerFlowRead.getMatrixRowsForSelection({
            from,
            to,
            investorScope,
            groupByStock,
            brokerCodes,
            stockSymbols: groupByStock
              ? rankedRows.map((row) => row.stock_symbol)
              : undefined,
            pairs: groupByStock
              ? undefined
              : rankedRows.map((row) => ({
                  brokerCode: row.broker_code,
                  stockSymbol: row.stock_symbol,
                })),
          });
  }

  const brokerCodesForLookup = Array.from(
    new Set(
      pointRows
        .map((row) => row.broker_code)
        .filter((brokerCode) => brokerCode.length > 0),
    ),
  );
  const stockSymbolsForLookup = Array.from(new Set(pointRows.map((row) => row.stock_symbol)));

  if (sortMetric === "value") {
    ownershipShareBases = await loadOwnershipShareBases(stockSymbolsForLookup);
  }

  const [brokerNames, stockMetadata, dailyPriceChanges] = await Promise.all([
    loadMetadataMap({
      table: "app.brokers",
      keyColumn: "code",
      keys: brokerCodesForLookup,
    }),
    loadStockMetadataMap(stockSymbolsForLookup),
    includePriceChange
      ? repositories.ohlcRead.getDailyPriceChanges({
          symbols: stockSymbolsForLookup,
          from,
          to,
        })
      : Promise.resolve([]),
  ]);
  const stockDailySignalRows =
    stockSymbolsForLookup.length > 0
      ? await repositories.brokerFlowRead.getMatrixRowsForSelection({
          from,
          to,
          investorScope,
          groupByStock: true,
          stockSymbols: stockSymbolsForLookup,
        })
      : [];

  const dailyPriceChangeMap = new Map(
    dailyPriceChanges.map((row) => [`${row.stock_symbol}:${row.trading_date}`, row.change_percentage]),
  );
  const stockFrequencySignalMap = new Map(
    stockDailySignalRows.map((row) => [
      `${row.stock_symbol}:${row.trade_date}`,
      resolveBrokerflowFrequencySignal({
        buyFrequency: row.daily_buy_frequency,
        sellFrequency: row.daily_sell_frequency,
      }),
    ]),
  );
  const dailyLotVolumes = await repositories.ohlcRead.getDailyLotVolumes({
    symbols: stockSymbolsForLookup,
    from,
    to,
  });
  const dailyMarketLotMap = new Map(
    dailyLotVolumes.map((row) => [`${row.stock_symbol}:${row.trading_date}`, row.market_lot]),
  );
  const totalMarketLotBySymbol = dailyLotVolumes.reduce((map, row) => {
    map.set(row.stock_symbol, (map.get(row.stock_symbol) ?? 0) + row.market_lot);
    return map;
  }, new Map<string, number>());

  const rowMap = new Map<string, MutableBrokerflowMatrixRow>();

  for (const point of pointRows) {
    const brokerCode = point.broker_code.length > 0 ? point.broker_code : null;
    const rowKey = `${brokerCode ?? "__stock__"}|${point.stock_symbol}`;
    const existing = rowMap.get(rowKey);
    const ownershipBaseShares =
      ownershipShareBases.get(point.stock_symbol)?.ownershipBaseShares ?? null;
    const ownershipChangePercentage = estimateOwnershipPercentage(
      point.daily_net_lot,
      ownershipBaseShares,
    );
    const cumulativeOwnershipPercentage = estimateOwnershipPercentage(
      point.total_net_lot,
      ownershipBaseShares,
    );
    const transactionLotSharePercentage = estimateTransactionLotSharePercentage(
      point.daily_net_lot,
      dailyMarketLotMap.get(`${point.stock_symbol}:${point.trade_date}`) ?? null,
    );
    const cumulativeTransactionLotSharePercentage = estimateTransactionLotSharePercentage(
      point.total_net_lot,
      totalMarketLotBySymbol.get(point.stock_symbol) ?? null,
    );
    const priceChangePercentage =
      dailyPriceChangeMap.get(`${point.stock_symbol}:${point.trade_date}`) ?? null;
    const frequencySignal =
      stockFrequencySignalMap.get(`${point.stock_symbol}:${point.trade_date}`) ?? null;

    if (!existing) {
      rowMap.set(rowKey, {
        brokerCode,
        brokerName: brokerCode ? brokerNames.get(brokerCode) ?? null : null,
        stockSymbol: point.stock_symbol,
        stockName: stockMetadata.get(point.stock_symbol)?.name ?? null,
        stockIconUrl: stockMetadata.get(point.stock_symbol)?.iconUrl ?? null,
        totalNetValue: point.total_net_value,
        cumulativeOwnershipPercentage,
        cumulativeAccumulationOwnershipPercentage: null,
        cumulativeTransactionLotSharePercentage,
        direction: toDirection(point.total_net_value),
        dates: {
          [point.trade_date]: {
            netValue: point.daily_net_value,
            ownershipChangePercentage,
            accumulationOwnershipPercentage: null,
            transactionLotSharePercentage,
            priceChangePercentage,
            frequencyDirection: frequencySignal?.direction ?? null,
            frequencyStrength: frequencySignal?.strength ?? null,
          },
        },
        __dailyNetLots: new Map([[point.trade_date, point.daily_net_lot]]),
      });
      continue;
    }

    existing.__dailyNetLots.set(point.trade_date, point.daily_net_lot);
    existing.dates[point.trade_date] = {
      netValue: point.daily_net_value,
      ownershipChangePercentage,
      accumulationOwnershipPercentage: null,
      transactionLotSharePercentage,
      priceChangePercentage,
      frequencyDirection: frequencySignal?.direction ?? null,
      frequencyStrength: frequencySignal?.strength ?? null,
    };
  }

  for (const row of rowMap.values()) {
    const ownershipBaseShares =
      ownershipShareBases.get(row.stockSymbol)?.ownershipBaseShares ?? null;
    const rebasedCumulativeLots = calculateRebasedCumulativeLots(
      availableDates.map((date) => row.__dailyNetLots.get(date) ?? "0"),
    );

    row.cumulativeAccumulationOwnershipPercentage =
      rebasedCumulativeLots.length > 0
        ? estimateOwnershipPercentage(
            rebasedCumulativeLots[rebasedCumulativeLots.length - 1] ?? BigInt(0),
            ownershipBaseShares,
          )
        : null;

    availableDates.forEach((date, index) => {
      const accumulationOwnershipPercentage = estimateOwnershipPercentage(
        rebasedCumulativeLots[index] ?? BigInt(0),
        ownershipBaseShares,
      );
      const existingCell = row.dates[date];
      const frequencySignal = stockFrequencySignalMap.get(`${row.stockSymbol}:${date}`) ?? null;

      if (existingCell) {
        existingCell.accumulationOwnershipPercentage = accumulationOwnershipPercentage;
        existingCell.frequencyDirection = frequencySignal?.direction ?? null;
        existingCell.frequencyStrength = frequencySignal?.strength ?? null;
        return;
      }

      row.dates[date] = {
        netValue: "0",
        ownershipChangePercentage: null,
        accumulationOwnershipPercentage,
        transactionLotSharePercentage: null,
        priceChangePercentage:
          dailyPriceChangeMap.get(`${row.stockSymbol}:${date}`) ?? null,
        frequencyDirection: frequencySignal?.direction ?? null,
        frequencyStrength: frequencySignal?.strength ?? null,
      };
    });
  }

  const rows: BrokerflowMatrixRow[] = Array.from(rowMap.values())
    .map((row) => {
      const { __dailyNetLots, ...nextRow } = row;
      void __dailyNetLots;
      return nextRow;
    })
    .sort((left, right) => {
      if (sortMetric === "ownership") {
        const ownershipDifference =
          getOwnershipSortValue(right.cumulativeOwnershipPercentage) -
          getOwnershipSortValue(left.cumulativeOwnershipPercentage);
        if (ownershipDifference !== 0) {
          return ownershipDifference;
        }
      }

      if (sortMetric === "accumulation") {
        const accumulationDifference =
          getAccumulationSortValue(right.cumulativeAccumulationOwnershipPercentage) -
          getAccumulationSortValue(left.cumulativeAccumulationOwnershipPercentage);
        if (accumulationDifference !== 0) {
          return accumulationDifference;
        }
      }

      if (sortMetric === "transaction") {
        const transactionDifference =
          getTransactionSortValue(right.cumulativeTransactionLotSharePercentage) -
          getTransactionSortValue(left.cumulativeTransactionLotSharePercentage);
        if (transactionDifference !== 0) {
          return transactionDifference;
        }
      }

      const valueDifference = Number(right.totalNetValue) - Number(left.totalNetValue);
      if (valueDifference !== 0) {
        return valueDifference;
      }

      if (left.stockSymbol !== right.stockSymbol) {
        return left.stockSymbol.localeCompare(right.stockSymbol);
      }

      return (left.brokerCode ?? "").localeCompare(right.brokerCode ?? "");
    });

  const response: BrokerflowMatrixResponse = {
    success: true,
    investorScope,
    groupByStock,
    requestedWindow: {
      from: from ?? null,
      to: to ?? null,
    },
    availableDates,
    summary: {
      matchedRows,
      returnedRows: rows.length,
      brokers: new Set(rows.map((row) => row.brokerCode).filter(Boolean)).size,
      stocks: new Set(rows.map((row) => row.stockSymbol)).size,
    },
    rows,
  };

  return Response.json(response);
}
