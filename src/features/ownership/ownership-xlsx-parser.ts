import { inflateRawSync } from "node:zlib";

import {
  buildOwnershipHolderKey,
  normalizeOwnershipInvestorName,
} from "@/features/ownership/ownership-investor-key";
import type { OwnershipHolding, OwnershipLocalForeignCode } from "@/features/ownership/types";

type ParsedOwnershipSnapshot = {
  snapshotDate: string;
  rows: OwnershipHolding[];
};

type XlsxCell = {
  ref: string;
  value: string;
};

const REQUIRED_HEADERS = new Set([
  "DATE",
  "SHARE_CODE",
  "ISSUER_NAME",
  "INVESTOR_NAME",
  "LOCAL_FOREIGN",
  "HOLDINGS_SCRIPLESS",
  "HOLDINGS_SCRIP",
  "TOTAL_HOLDING_SHARES",
  "PERCENTAGE",
]);

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function extractZipEntry(buffer: Buffer, entryName: string) {
  const signature = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
  let offset = 0;

  while ((offset = buffer.indexOf(signature, offset)) !== -1) {
    const compression = buffer.readUInt16LE(offset + 8);
    const compressedSize = buffer.readUInt32LE(offset + 18);
    const fileNameLength = buffer.readUInt16LE(offset + 26);
    const extraLength = buffer.readUInt16LE(offset + 28);
    const fileNameStart = offset + 30;
    const fileName = buffer.subarray(fileNameStart, fileNameStart + fileNameLength).toString("utf8");
    const dataStart = fileNameStart + fileNameLength + extraLength;
    const dataEnd = dataStart + compressedSize;

    if (fileName === entryName) {
      const compressed = buffer.subarray(dataStart, dataEnd);
      if (compression === 0) {
        return compressed.toString("utf8");
      }
      if (compression === 8) {
        return inflateRawSync(compressed).toString("utf8");
      }
      throw new Error(`Unsupported XLSX compression method ${compression} for ${entryName}.`);
    }

    offset = dataEnd;
  }

  return null;
}

function decodeXml(value: string) {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

function readSharedStrings(buffer: Buffer) {
  const xml = extractZipEntry(buffer, "xl/sharedStrings.xml");
  if (!xml) {
    return [];
  }

  return Array.from(xml.matchAll(/<si[\s\S]*?<\/si>/g)).map(([si]) =>
    normalizeWhitespace(
      Array.from(si.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g))
        .map((match) => decodeXml(match[1] ?? ""))
        .join(""),
    ),
  );
}

function cellColumn(ref: string) {
  const match = ref.match(/^([A-Z]+)/i);
  return match ? match[1].toUpperCase() : ref;
}

function parseWorksheetRows(buffer: Buffer) {
  const xml = extractZipEntry(buffer, "xl/worksheets/sheet1.xml");
  if (!xml) {
    throw new Error("XLSX worksheet xl/worksheets/sheet1.xml tidak ditemukan.");
  }

  const sharedStrings = readSharedStrings(buffer);
  const rows: XlsxCell[][] = [];

  for (const rowMatch of xml.matchAll(/<row\b[^>]*>[\s\S]*?<\/row>/g)) {
    const rowXml = rowMatch[0];
    const cells: XlsxCell[] = [];

    for (const cellMatch of rowXml.matchAll(/<c\b([^>]*)(?:>([\s\S]*?)<\/c>|\/>)/g)) {
      const attributes = cellMatch[1] ?? "";
      const body = cellMatch[2] ?? "";
      const ref = attributes.match(/\br="([^"]+)"/)?.[1] ?? "";
      const type = attributes.match(/\bt="([^"]+)"/)?.[1] ?? "";
      const rawValue = body.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1] ?? "";
      const inlineValue = body.match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ?? "";
      const value =
        type === "s"
          ? sharedStrings[Number(rawValue)] ?? ""
          : type === "inlineStr"
            ? decodeXml(inlineValue)
            : decodeXml(rawValue);

      cells.push({ ref, value: normalizeWhitespace(value) });
    }

    rows.push(cells);
  }

  return rows;
}

function normalizeHeader(value: string) {
  return normalizeWhitespace(value).toUpperCase();
}

function parseExcelSerialDate(value: string) {
  if (!/^\d+(?:\.\d+)?$/.test(value)) {
    return null;
  }

  const serial = Number(value);
  if (!Number.isFinite(serial)) {
    return null;
  }

  const epoch = Date.UTC(1899, 11, 30);
  const date = new Date(epoch + Math.round(serial) * 86_400_000);
  return date.toISOString().slice(0, 10);
}

function normalizeLocalForeignCode(value: string): OwnershipLocalForeignCode {
  const normalized = value.trim().toUpperCase();
  if (normalized === "L" || normalized === "D") return "D";
  if (normalized === "A" || normalized === "F") return "F";
  return "U";
}

function parseBigIntCell(value: string) {
  const normalized = value.replace(/[,.\s]/g, "");
  if (!/^\d+$/.test(normalized)) {
    return null;
  }
  return BigInt(normalized);
}

function parseNumberCell(value: string) {
  const normalized = value.replace(",", ".");
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function buildHeaderMap(headerRow: XlsxCell[]) {
  const map = new Map<string, string>();
  for (const cell of headerRow) {
    const header = normalizeHeader(cell.value);
    if (header) {
      map.set(header, cellColumn(cell.ref));
    }
  }
  return map;
}

function getRowValue(rowMap: Map<string, string>, headerMap: Map<string, string>, header: string) {
  return rowMap.get(headerMap.get(header) ?? "") ?? "";
}

export function parseOwnershipXlsxBuffer(buffer: Buffer): ParsedOwnershipSnapshot {
  const rows = parseWorksheetRows(buffer);
  const headerRow = rows.find((row) => {
    const headers = new Set(row.map((cell) => normalizeHeader(cell.value)));
    return Array.from(REQUIRED_HEADERS).every((header) => headers.has(header));
  });

  if (!headerRow) {
    throw new Error("Header ownership XLSX tidak ditemukan atau format file berubah.");
  }

  const headerMap = buildHeaderMap(headerRow);
  const aggregatedRows = new Map<string, OwnershipHolding>();

  for (const row of rows.slice(rows.indexOf(headerRow) + 1)) {
    const rowMap = new Map(row.map((cell) => [cellColumn(cell.ref), cell.value]));
    const snapshotDate = parseExcelSerialDate(getRowValue(rowMap, headerMap, "DATE"));
    const stockSymbol = getRowValue(rowMap, headerMap, "SHARE_CODE").trim().toUpperCase();
    const investorName = getRowValue(rowMap, headerMap, "INVESTOR_NAME");
    const totalHoldingShares = parseBigIntCell(getRowValue(rowMap, headerMap, "TOTAL_HOLDING_SHARES"));
    const percentage = parseNumberCell(getRowValue(rowMap, headerMap, "PERCENTAGE"));

    if (!snapshotDate || !stockSymbol || !investorName || totalHoldingShares === null || percentage === null) {
      continue;
    }

    let holdingsScripless = parseBigIntCell(getRowValue(rowMap, headerMap, "HOLDINGS_SCRIPLESS")) ?? BigInt(0);
    const holdingsScrip = parseBigIntCell(getRowValue(rowMap, headerMap, "HOLDINGS_SCRIP")) ?? BigInt(0);
    if (holdingsScripless + holdingsScrip !== totalHoldingShares) {
      holdingsScripless = totalHoldingShares - holdingsScrip;
    }
    const key = `${snapshotDate}_${buildOwnershipHolderKey(stockSymbol, investorName)}`;
    const existing = aggregatedRows.get(key);

    if (!existing) {
      aggregatedRows.set(key, {
        snapshotDate,
        stockSymbol,
        issuerName: getRowValue(rowMap, headerMap, "ISSUER_NAME"),
        investorName: normalizeOwnershipInvestorName(investorName),
        investorType:
          getRowValue(rowMap, headerMap, "INVESTOR_TYPE") ||
          getRowValue(rowMap, headerMap, "INVESTOR_CLASSIFICATION") ||
          "UNKNOWN",
        localForeignCode: normalizeLocalForeignCode(getRowValue(rowMap, headerMap, "LOCAL_FOREIGN")),
        nationality: getRowValue(rowMap, headerMap, "NATIONALITY"),
        domicile: getRowValue(rowMap, headerMap, "DOMICILE"),
        holdingsScripless,
        holdingsScrip,
        totalHoldingShares,
        percentage,
      });
      continue;
    }

    existing.holdingsScripless += holdingsScripless;
    existing.holdingsScrip += holdingsScrip;
    existing.totalHoldingShares += totalHoldingShares;
    existing.percentage = Number((existing.percentage + percentage).toFixed(6));
  }

  const ownershipRows = Array.from(aggregatedRows.values()).sort((left, right) => {
    if (left.stockSymbol !== right.stockSymbol) return left.stockSymbol.localeCompare(right.stockSymbol);
    return left.investorName.localeCompare(right.investorName);
  });

  if (ownershipRows.length === 0) {
    throw new Error("No valid ownership rows extracted from XLSX.");
  }

  const snapshotDate = ownershipRows[0].snapshotDate;
  if (new Set(ownershipRows.map((row) => row.snapshotDate)).size !== 1) {
    throw new Error("Ownership XLSX contains multiple snapshot dates. Expected a single-date report.");
  }

  return { snapshotDate, rows: ownershipRows };
}
