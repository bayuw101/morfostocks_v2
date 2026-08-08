import { createHash } from "node:crypto";

import type {
  PostgresCommandExecutor,
  SqlValue,
} from "@/features/data-platform/repositories/types";
import { buildBulkInsertStatement } from "@/features/data-platform/repositories/sql";

type SqlRow = Record<string, SqlValue>;

export type StockReferenceInput = {
  symbol: string;
  name?: string | null;
  exchange?: string;
  country?: string | null;
  sector?: string | null;
  industry?: string | null;
  subSector?: string | null;
  status?: string | null;
  typeCompany?: string | null;
  listingBoard?: string | null;
  isActive?: boolean;
  isTradeable?: boolean;
  stockbitCompanyId?: string | null;
  iconUrl?: string | null;
  corpactionActive?: boolean;
  corpaction?: Record<string, unknown> | null;
  notation?: unknown[];
  indexes?: string[];
  catalogs?: unknown[];
  source?: string;
  lastSeenAt?: Date;
  metadata?: Record<string, unknown>;
};

export type CorporateActionInput = {
  eventKey: string;
  stockSymbol: string;
  actionType: string;
  sourceEventId?: string | null;
  active?: boolean;
  announcementDate?: string | null;
  cumDate?: string | null;
  exDate?: string | null;
  recordingDate?: string | null;
  paymentDate?: string | null;
  effectiveDate?: string | null;
  cashValue?: number | null;
  currency?: string | null;
  ratioOld?: number | null;
  ratioNew?: number | null;
  adjustmentFactor?: number | null;
  subscriptionPrice?: number | null;
  publishedAt?: string | null;
  sourceUpdatedAt?: string | null;
  availableAt: Date;
  source?: string;
  sourceRevision?: string | null;
  rawPayload: Record<string, unknown>;
};

export type BrokerReferenceInput = {
  code: string;
  name: string;
  permission?: string | null;
  brokerGroup?: string | null;
  investorType?: string | null;
  isActive?: boolean;
  topRank?: number | null;
  source?: string;
  lastSeenAt?: Date;
  metadata?: Record<string, unknown>;
};

export interface ReferenceWriteRepository {
  listValidStockSymbols?(): Promise<string[]>;
  createCorporateActionRun?(params: { runId: string; requestedCount: number }): Promise<void>;
  finishCorporateActionRun?(params: { runId: string; status: "completed" | "partial" | "failed"; processedCount: number; failedSymbols: string[]; importedEventCount: number }): Promise<void>;
  listCorporateActionActiveSymbols?(): Promise<string[]>;
  ensureStocks(symbols: string[]): Promise<void>;
  upsertStocks(stocks: StockReferenceInput[]): Promise<void>;
  upsertCorporateActions?(actions: CorporateActionInput[]): Promise<void>;
  upsertBrokers(brokers: BrokerReferenceInput[]): Promise<void>;
}

function toJsonString(value: unknown) {
  return JSON.stringify(value ?? {});
}

export function createReferenceWriteRepository(
  executor: PostgresCommandExecutor,
): ReferenceWriteRepository {
  return {
    async listValidStockSymbols() {
      const rows = await executor.query<{ symbol: string }>({
        text: `SELECT symbol FROM app.stocks WHERE symbol ~ '^[A-Z][A-Z0-9]{1,9}$' ORDER BY symbol`,
        values: [],
      });
      return rows.map((row) => row.symbol);
    },

    async createCorporateActionRun({ runId, requestedCount }) {
      await executor.execute({
        text: `INSERT INTO market.corporate_action_collection_runs (run_id, status, requested_count) VALUES ($1::uuid, 'running', $2)`,
        values: [runId, requestedCount],
      });
    },

    async finishCorporateActionRun({ runId, status, processedCount, failedSymbols, importedEventCount }) {
      await executor.execute({
        text: `UPDATE market.corporate_action_collection_runs SET status=$2, processed_count=$3, failed_symbols=$4::jsonb, imported_event_count=$5, completed_at=NOW() WHERE run_id=$1::uuid`,
        values: [runId, status, processedCount, JSON.stringify(failedSymbols), importedEventCount],
      });
    },

    async listCorporateActionActiveSymbols() {
      const rows = await executor.query<{ symbol: string }>({
        text: `
          SELECT symbol
          FROM app.stocks
          WHERE corpaction_active = true
            AND symbol ~ '^[A-Z][A-Z0-9]{1,9}$'
          ORDER BY symbol ASC
        `,
        values: [],
      });
      return rows.map((row) => row.symbol);
    },

    async ensureStocks(symbols) {
      const normalizedSymbols = Array.from(
        new Set(
          symbols
            .map((symbol) => symbol.trim().toUpperCase())
            .filter(Boolean),
        ),
      );

      if (normalizedSymbols.length === 0) {
        return;
      }

      const statement = buildBulkInsertStatement(
        "app.stocks",
        [
          "symbol",
          "name",
          "exchange",
          "country",
          "sector",
          "industry",
          "sub_sector",
          "status",
          "type_company",
          "listing_board",
          "is_active",
          "is_tradeable",
          "stockbit_company_id",
          "icon_url",
          "corpaction_active",
          "corpaction_json",
          "notation_json",
          "indexes_json",
          "catalogs_json",
          "source",
          "last_seen_at",
          "metadata",
        ],
        normalizedSymbols.map((symbol) => ({
          symbol,
          name: null,
          exchange: "IDX",
          country: null,
          sector: null,
          industry: null,
          sub_sector: null,
          status: null,
          type_company: null,
          listing_board: null,
          is_active: true,
          is_tradeable: true,
          stockbit_company_id: null,
          icon_url: null,
          corpaction_active: false,
          corpaction_json: toJsonString({}),
          notation_json: toJsonString([]),
          indexes_json: toJsonString([]),
          catalogs_json: toJsonString([]),
          source: "stockbit",
          last_seen_at: null,
          metadata: toJsonString({}),
        })),
        {
          conflictColumns: ["symbol"],
        },
      );

      await executor.execute(statement);
    },

    async upsertStocks(stocks) {
      const bySymbol = new Map<string, SqlRow>();

      for (const stock of stocks) {
        const symbol = stock.symbol.trim().toUpperCase();
        if (!symbol) {
          continue;
        }

        bySymbol.set(symbol, {
          symbol,
          name: stock.name ?? null,
          exchange: stock.exchange ?? "IDX",
          country: stock.country ?? null,
          sector: stock.sector ?? null,
          industry: stock.industry ?? stock.subSector ?? null,
          sub_sector: stock.subSector ?? stock.industry ?? null,
          status: stock.status ?? null,
          type_company: stock.typeCompany ?? null,
          listing_board: stock.listingBoard ?? null,
          is_active: stock.isActive ?? true,
          is_tradeable: stock.isTradeable ?? true,
          stockbit_company_id: stock.stockbitCompanyId ?? null,
          icon_url: stock.iconUrl ?? null,
          corpaction_active: stock.corpactionActive ?? false,
          corpaction_json: toJsonString(stock.corpaction ?? {}),
          notation_json: toJsonString(stock.notation ?? []),
          indexes_json: toJsonString(stock.indexes ?? []),
          catalogs_json: toJsonString(stock.catalogs ?? []),
          source: stock.source ?? "stockbit",
          last_seen_at: stock.lastSeenAt ?? null,
          metadata: toJsonString(stock.metadata ?? {}),
        });
      }

      const normalizedSymbols = Array.from(bySymbol.values());

      if (normalizedSymbols.length === 0) {
        return;
      }

      const statement = buildBulkInsertStatement(
        "app.stocks",
        [
          "symbol",
          "name",
          "exchange",
          "country",
          "sector",
          "industry",
          "sub_sector",
          "status",
          "type_company",
          "listing_board",
          "is_active",
          "is_tradeable",
          "stockbit_company_id",
          "icon_url",
          "corpaction_active",
          "corpaction_json",
          "notation_json",
          "indexes_json",
          "catalogs_json",
          "source",
          "last_seen_at",
          "metadata",
        ],
        normalizedSymbols,
        {
          conflictColumns: ["symbol"],
          updateColumns: [
            "name",
            "exchange",
            "country",
            "sector",
            "industry",
            "sub_sector",
            "status",
            "type_company",
            "listing_board",
            "is_active",
            "is_tradeable",
            "stockbit_company_id",
            "icon_url",
            "corpaction_active",
            "corpaction_json",
            "notation_json",
            "indexes_json",
            "catalogs_json",
            "source",
            "last_seen_at",
            "metadata",
          ],
        },
      );

      await executor.execute(statement);

      for (const stock of stocks) {
        const symbol = stock.symbol.trim().toUpperCase();
        if (!symbol) continue;
        const state = {
          symbol,
          name: stock.name ?? null,
          sector: stock.sector ?? null,
          industry: stock.industry ?? stock.subSector ?? null,
          sub_sector: stock.subSector ?? stock.industry ?? null,
          status: stock.status ?? null,
          is_active: stock.isActive ?? true,
          is_tradeable: stock.isTradeable ?? true,
          source: stock.source ?? "stockbit",
        };
        await executor.execute({
          text: `INSERT INTO market.security_reference_history (
            symbol,name,sector,industry,sub_sector,status,is_active,is_tradeable,source,available_at,reference_hash
          ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
          ON CONFLICT (symbol,reference_hash) DO NOTHING`,
          values: [symbol,state.name,state.sector,state.industry,state.sub_sector,state.status,
            state.is_active,state.is_tradeable,state.source,stock.lastSeenAt ?? new Date(),
            createHash("sha256").update(JSON.stringify(state)).digest("hex")],
        });
      }
    },

    async upsertCorporateActions(actions) {
      const byEventKey = new Map<string, SqlRow>();
      for (const action of actions) {
        const eventKey = action.eventKey.trim();
        const stockSymbol = action.stockSymbol.trim().toUpperCase();
        if (!eventKey || !stockSymbol) continue;
        byEventKey.set(eventKey, {
          event_key: eventKey,
          stock_symbol: stockSymbol,
          action_type: action.actionType.trim().toLowerCase(),
          source_event_id: action.sourceEventId ?? null,
          is_active: action.active ?? false,
          announcement_date: action.announcementDate ?? null,
          cum_date: action.cumDate ?? null,
          ex_date: action.exDate ?? null,
          recording_date: action.recordingDate ?? null,
          payment_date: action.paymentDate ?? null,
          effective_date: action.effectiveDate ?? null,
          cash_value: action.cashValue ?? null,
          currency: action.currency ?? null,
          ratio_old: action.ratioOld ?? null,
          ratio_new: action.ratioNew ?? null,
          adjustment_factor: action.adjustmentFactor ?? null,
          subscription_price: action.subscriptionPrice ?? null,
          published_at: action.publishedAt ?? null,
          source_updated_at: action.sourceUpdatedAt ?? null,
          available_at: action.availableAt,
          source: action.source ?? "stockbit",
          source_revision: action.sourceRevision ?? null,
          raw_payload: toJsonString(action.rawPayload),
        });
      }
      const rows = Array.from(byEventKey.values());
      if (rows.length === 0) return;
      await executor.execute(buildBulkInsertStatement(
        "market.corporate_actions",
        ["event_key", "stock_symbol", "action_type", "source_event_id", "is_active", "announcement_date", "cum_date", "ex_date", "recording_date", "payment_date", "effective_date", "cash_value", "currency", "ratio_old", "ratio_new", "adjustment_factor", "subscription_price", "published_at", "source_updated_at", "available_at", "source", "source_revision", "raw_payload"],
        rows,
        {
          conflictColumns: ["event_key"],
          updateColumns: ["is_active", "announcement_date", "cum_date", "ex_date", "recording_date", "payment_date", "effective_date", "cash_value", "currency", "ratio_old", "ratio_new", "adjustment_factor", "subscription_price", "published_at", "source_updated_at", "available_at", "source_revision", "raw_payload"],
        },
      ));
    },

    async upsertBrokers(brokers) {
      const byCode = new Map<string, SqlRow>();

      for (const broker of brokers) {
        const code = broker.code.trim().toUpperCase();
        const name = broker.name?.trim();
        if (!code || !name) {
          continue;
        }

        byCode.set(code, {
          code,
          name,
          permission: broker.permission ?? null,
          broker_group: broker.brokerGroup ?? null,
          is_active: broker.isActive ?? true,
          investor_type: broker.investorType ?? null,
          top_rank: broker.topRank ?? null,
          source: broker.source ?? "stockbit",
          last_seen_at: broker.lastSeenAt ?? null,
          metadata: toJsonString(broker.metadata ?? {}),
        });
      }

      const normalizedBrokers = Array.from(byCode.values());

      if (normalizedBrokers.length === 0) {
        return;
      }

      const statement = buildBulkInsertStatement(
        "app.brokers",
        [
          "code",
          "name",
          "permission",
          "broker_group",
          "is_active",
          "investor_type",
          "top_rank",
          "source",
          "last_seen_at",
          "metadata",
        ],
        normalizedBrokers,
        {
          conflictColumns: ["code"],
          updateColumns: [
            "name",
            "permission",
            "broker_group",
            "is_active",
            "investor_type",
            "top_rank",
            "source",
            "last_seen_at",
            "metadata",
          ],
        },
      );

      await executor.execute(statement);
    },
  };
}
