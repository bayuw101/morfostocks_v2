import { beforeEach, describe, expect, it, vi } from "vitest";

import { syncBrokerBatch } from "@/features/collectors/broker/sync-broker-batch";
import { syncBroker } from "@/features/collectors/broker/sync-broker";

vi.mock("@/features/collectors/broker/sync-broker", () => ({
  syncBroker: vi.fn(),
}));

describe("syncBrokerBatch", () => {
  const syncBrokerMock = vi.mocked(syncBroker);

  beforeEach(() => {
    syncBrokerMock.mockReset();
  });

  it("loops all broker codes and emits a completion summary", async () => {
    const onProgress = vi.fn();

    syncBrokerMock
      .mockResolvedValueOnce({
        ok: true,
        brokerCode: "AK",
        brokerName: "UBS Sekuritas Indonesia",
        fetched: 4,
        rowsInserted: 120,
      })
      .mockResolvedValueOnce({
        ok: true,
        brokerCode: "CC",
        skipped: true,
        reason: "No data found for requested range",
      });

    const result = await syncBrokerBatch({
      brokerCodes: ["ak", "cc"],
      token: "token",
      from: "2026-04-01",
      to: "2026-04-03",
      repositories: {
        reference: {
          ensureStocks: vi.fn(),
          upsertStocks: vi.fn(),
          upsertBrokers: vi.fn(),
        },
        brokerFlow: {
          listExistingTradeDates: vi.fn(),
          replaceBrokerWindow: vi.fn(),
          insertDailyRows: vi.fn(),
        },
      },
      onProgress,
    });

    expect(syncBrokerMock).toHaveBeenCalledTimes(2);
    expect(syncBrokerMock).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        brokerCode: "AK",
        token: "token",
        from: "2026-04-01",
        to: "2026-04-03",
      }),
    );
    expect(syncBrokerMock).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        brokerCode: "CC",
      }),
    );

    expect(result).toMatchObject({
      total: 2,
      completed: 2,
      successCount: 1,
      skippedCount: 1,
      errorCount: 0,
    });

    expect(onProgress).toHaveBeenCalledWith({
      type: "batch_start",
      total: 2,
      brokerCodes: ["AK", "CC"],
    });
    expect(onProgress).toHaveBeenLastCalledWith(
      expect.objectContaining({
        type: "done",
        total: 2,
        completed: 2,
        successCount: 1,
        skippedCount: 1,
        errorCount: 0,
      }),
    );
  });

  it("marks fatal unauthorized broker errors in the batch summary", async () => {
    const onProgress = vi.fn();

    syncBrokerMock
      .mockResolvedValueOnce({
        ok: false,
        brokerCode: "AK",
        error: "Invalid Stockbit token (Unauthorized)",
      })
      .mockResolvedValueOnce({
        ok: true,
        brokerCode: "CC",
        brokerName: "Credit Suisse Sekuritas",
        fetched: 2,
        rowsInserted: 32,
      });

    const result = await syncBrokerBatch({
      brokerCodes: ["AK", "CC"],
      token: "token",
      repositories: {
        reference: {
          ensureStocks: vi.fn(),
          upsertStocks: vi.fn(),
          upsertBrokers: vi.fn(),
        },
        brokerFlow: {
          listExistingTradeDates: vi.fn(),
          replaceBrokerWindow: vi.fn(),
          insertDailyRows: vi.fn(),
        },
      },
      onProgress,
    });

    expect(result).toMatchObject({
      total: 2,
      completed: expect.any(Number),
      successCount: expect.any(Number),
      skippedCount: 0,
      errorCount: 1,
    });
    expect(onProgress).toHaveBeenCalledWith(
      expect.objectContaining({
        type: "broker_error",
        brokerCode: "AK",
        fatal: true,
      }),
    );
  });

  it("retries transient broker failures before succeeding", async () => {
    syncBrokerMock
      .mockRejectedValueOnce(new Error("socket hang up"))
      .mockResolvedValueOnce({
        ok: true,
        brokerCode: "AK",
        brokerName: "UBS Sekuritas Indonesia",
        fetched: 3,
        rowsInserted: 87,
      });

    const result = await syncBrokerBatch({
      brokerCodes: ["AK"],
      token: "token",
      repositories: {
        reference: {
          ensureStocks: vi.fn(),
          upsertStocks: vi.fn(),
          upsertBrokers: vi.fn(),
        },
        brokerFlow: {
          listExistingTradeDates: vi.fn(),
          replaceBrokerWindow: vi.fn(),
          insertDailyRows: vi.fn(),
        },
      },
    });

    expect(syncBrokerMock).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({
      total: 1,
      completed: 1,
      successCount: 1,
      skippedCount: 0,
      errorCount: 0,
    });
  });

  it("passes force rewrite through to each broker sync call", async () => {
    syncBrokerMock.mockResolvedValue({
      ok: true,
      brokerCode: "AK",
      brokerName: "UBS Sekuritas Indonesia",
      fetched: 3,
      rowsInserted: 87,
    });

    await syncBrokerBatch({
      brokerCodes: ["AK"],
      token: "token",
      from: "2026-04-01",
      to: "2026-04-03",
      forceRewrite: true,
      repositories: {
        reference: {
          ensureStocks: vi.fn(),
          upsertStocks: vi.fn(),
          upsertBrokers: vi.fn(),
        },
        brokerFlow: {
          listExistingTradeDates: vi.fn(),
          replaceBrokerWindow: vi.fn(),
          insertDailyRows: vi.fn(),
        },
      },
    });

    expect(syncBrokerMock).toHaveBeenCalledWith(
      expect.objectContaining({
        brokerCode: "AK",
        forceRewrite: true,
      }),
    );
  });
});
