import { readFile } from "node:fs/promises";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { auditOwnershipSnapshot } from "@/features/ownership/ownership-audit";
import { parseOwnershipXlsxBuffer } from "@/features/ownership/ownership-xlsx-parser";
import { buildOwnershipChanges } from "@/features/ownership/sync-ownership-upload";

async function readOwnershipXlsxBuffer(fileName: string) {
  return readFile(path.join(process.cwd(), "docs", "ownership", fileName));
}

describe("ownership xlsx parser", () => {
  it("parses raw KSEI XLSX rows into a normalized single-month snapshot", async () => {
    const snapshot = parseOwnershipXlsxBuffer(
      await readOwnershipXlsxBuffer("peng-02-00011-satu-persen.xlsx"),
    );

    expect(snapshot.snapshotDate).toBe("2026-02-27");
    expect(snapshot.rows.length).toBeGreaterThan(1_000);
    expect(snapshot.rows.every((row) => row.snapshotDate === "2026-02-27")).toBe(true);
    expect(snapshot.rows.find((row) => row.stockSymbol === "AADI" && row.investorName === "GARIBALDI THOHIR"))
      .toMatchObject({
        totalHoldingShares: BigInt("454011607"),
        percentage: 5.83,
      });
    expect(auditOwnershipSnapshot(snapshot.rows).issues).toEqual([]);
  });

  it("normalizes naming drift so month-by-month changes stay traceable", async () => {
    const june = parseOwnershipXlsxBuffer(await readOwnershipXlsxBuffer("peng-06-00015-satu-persen.xlsx"));
    const july = parseOwnershipXlsxBuffer(
      await readOwnershipXlsxBuffer("peng-2026-07-00016-satu-persen.xlsx"),
    );

    const { changes } = buildOwnershipChanges({
      baseline: june.rows,
      next: july.rows,
      snapshotDate: july.snapshotDate,
      sourceFileName: "peng-2026-07-00016-satu-persen.xlsx",
      sourceFileChecksum: "checksum-july",
    });

    expect(july.snapshotDate).toBe("2026-07-31");
    expect(changes.find((change) => change.stockSymbol === "AADI" && change.investorName === "SARATOGA INVESTAMA SEDAYA"))
      .toBeUndefined();
    expect(changes.find((change) => change.stockSymbol === "MTEL" && change.investorName === "TELKOM INDONESIA"))
      .toBeUndefined();
    expect(changes.find((change) => change.stockSymbol === "AADI" && change.investorName === "T PERMADI RACHMAT"))
      .toMatchObject({
        changeType: "increase",
        previousTotalHoldingShares: BigInt("256255018"),
        newTotalHoldingShares: BigInt("271164118"),
      });
  });
});
