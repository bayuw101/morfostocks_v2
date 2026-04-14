import PDFParser, { type Output, type Text } from "pdf2json";

import {
  buildOwnershipHolderKey,
  normalizeOwnershipInvestorName,
} from "@/features/ownership/ownership-investor-key";
import type {
  OwnershipHolding,
  OwnershipLocalForeignCode,
} from "@/features/ownership/types";

type OwnershipPdfElement = {
  text: string;
  x: number;
  y: number;
  w: number;
};

type OwnershipParsedRow = {
  dateStr: string;
  stockSymbol: string;
  issuerName: string;
  investorName: string;
  investorType: string;
  localForeignCode: OwnershipLocalForeignCode;
  nationality: string;
  domicile: string;
  holdingsScripless: bigint;
  holdingsScrip: bigint;
  totalHoldingShares: bigint;
  percentage: number;
};

type ParsedOwnershipSnapshot = {
  snapshotDate: string;
  rows: OwnershipHolding[];
};

const OWNERSHIP_DATE_PATTERN = /^\d{2}-[a-zA-Z]{3}-\d{4}$/;
const OWNERSHIP_PCT_PATTERN = /^\d{1,3},\d{1,4}$/;
const OWNERSHIP_NUM_PATTERN = /^\d[\d.]*$/;
const OWNERSHIP_HEADER_TOKENS = new Set([
  "DATE",
  "SHARE_CODE",
  "ISSUER_NAME",
  "INVESTOR_NAME",
  "INVESTOR_TYPE",
  "LOCAL_FOREIGN",
  "NATIONALITY",
  "DOMICILE",
  "HOLDINGS_SCRIPLESS",
  "HOLDINGS_SCRIP",
  "TOTAL_HOLDING_SHARES",
  "PERCENTAGE",
]);
const OWNERSHIP_IGNORED_TEXT_PARTIALS = [
  "This file is electronically generated",
  "electronically generated",
  "*Disclaimer:",
  "*Penafian:",
];
const MONTH_INDEX: Record<string, number> = {
  JAN: 0,
  FEB: 1,
  MAR: 2,
  APR: 3,
  MAY: 4,
  JUN: 5,
  JUL: 6,
  AUG: 7,
  SEP: 8,
  OCT: 9,
  NOV: 10,
  DEC: 11,
};

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeLocalForeignCode(value: string): OwnershipLocalForeignCode {
  const normalized = value.trim().toUpperCase();

  if (normalized === "L" || normalized === "D") {
    return "D";
  }

  if (normalized === "A" || normalized === "F") {
    return "F";
  }

  return "U";
}

function parseOwnershipDateKey(value: string) {
  const match = value.match(/^(\d{2})-([a-zA-Z]{3})-(\d{4})$/);
  if (!match) {
    return null;
  }

  const monthIndex = MONTH_INDEX[match[2].toUpperCase()];
  if (monthIndex === undefined) {
    return null;
  }

  const utcDate = new Date(Date.UTC(Number(match[3]), monthIndex, Number(match[1])));
  return utcDate.toISOString().slice(0, 10);
}

function decodePdfText(textItem: Text) {
  const rawText = textItem.R.map((segment) => {
    try {
      return decodeURIComponent(segment.T);
    } catch {
      return segment.T;
    }
  }).join("");

  return normalizeWhitespace(rawText);
}

function splitClusterRows(elements: OwnershipPdfElement[]) {
  const dateCount = elements.filter((element) => OWNERSHIP_DATE_PATTERN.test(element.text)).length;
  if (dateCount <= 1) {
    return [elements];
  }

  const groupedByY: Array<{ y: number; elements: OwnershipPdfElement[] }> = [];

  for (const element of elements) {
    let group = groupedByY.find((candidate) => Math.abs(candidate.y - element.y) <= 0.1);
    if (!group) {
      group = { y: element.y, elements: [] };
      groupedByY.push(group);
    }

    group.elements.push(element);
  }

  groupedByY.sort((left, right) => left.y - right.y);
  return groupedByY.map((group) => group.elements);
}

function parseRowElements(elements: OwnershipPdfElement[]): OwnershipParsedRow | null {
  const sorted = [...elements]
    .sort((left, right) => left.x - right.x)
    .filter((element) => !OWNERSHIP_HEADER_TOKENS.has(element.text.toUpperCase()));

  const dateElement = sorted.find((element) => OWNERSHIP_DATE_PATTERN.test(element.text));
  if (!dateElement) {
    return null;
  }

  const stockElement = sorted.find(
    (element) => element.x > dateElement.x && element.x < 5 && /^[A-Z0-9.]{2,10}$/.test(element.text),
  );
  if (!stockElement) {
    return null;
  }

  let percentageIndex = -1;
  for (let index = sorted.length - 1; index >= 0; index -= 1) {
    if (OWNERSHIP_PCT_PATTERN.test(sorted[index].text)) {
      percentageIndex = index;
      break;
    }
  }

  if (percentageIndex === -1) {
    return null;
  }

  const numberIndexes: number[] = [];
  for (let index = percentageIndex - 1; index >= 0; index -= 1) {
    if (OWNERSHIP_NUM_PATTERN.test(sorted[index].text)) {
      numberIndexes.push(index);
      if (numberIndexes.length === 3) {
        break;
      }
    }
  }

  if (numberIndexes.length < 3) {
    return null;
  }

  numberIndexes.sort((left, right) => left - right);
  const [scriplessIndex, scripIndex, totalIndex] = numberIndexes;
  const holdingsScripless = sorted[scriplessIndex].text.replaceAll(".", "");
  const holdingsScrip = sorted[scripIndex].text.replaceAll(".", "");
  const totalHoldingShares = sorted[totalIndex].text.replaceAll(".", "");

  if (
    !/^\d+$/.test(holdingsScripless) ||
    !/^\d+$/.test(holdingsScrip) ||
    !/^\d+$/.test(totalHoldingShares)
  ) {
    return null;
  }

  const issuerName = normalizeWhitespace(
    sorted
      .filter((element) => element.x >= 4 && element.x < 10)
      .map((element) => element.text)
      .join(" "),
  );
  const investorName = normalizeWhitespace(
    sorted
      .filter((element) => element.x >= 10 && element.x < 23)
      .map((element) => element.text)
      .join(" "),
  );

  if (!issuerName || !investorName) {
    return null;
  }

  const metaTokens = sorted
    .slice(0, scriplessIndex)
    .filter((element) => element.x >= 23 && element.x < 37)
    .map((element) => normalizeWhitespace(element.text))
    .filter(Boolean);

  let investorType = "UNKNOWN";
  let localForeignCode: OwnershipLocalForeignCode = "U";
  let nationality = "";
  let domicile = "";

  const localForeignIndex = metaTokens.findIndex((token) => /^[LADF]$/i.test(token));
  if (localForeignIndex !== -1) {
    localForeignCode = normalizeLocalForeignCode(metaTokens[localForeignIndex]);

    const maybeInvestorType = metaTokens[localForeignIndex - 1];
    if (maybeInvestorType && /^[A-Z]{1,4}$/.test(maybeInvestorType)) {
      investorType = maybeInvestorType;
    }

    const trailingMeta = metaTokens.slice(localForeignIndex + 1);
    if (trailingMeta.length === 1) {
      domicile = trailingMeta[0];
    } else if (trailingMeta.length >= 2) {
      nationality = trailingMeta[0];
      domicile = trailingMeta.slice(1).join(" ");
    }
  }

  const percentage = Number.parseFloat(sorted[percentageIndex].text.replace(",", "."));
  if (Number.isNaN(percentage)) {
    return null;
  }

  return {
    dateStr: dateElement.text,
    stockSymbol: stockElement.text.trim().toUpperCase(),
    issuerName,
    investorName,
    investorType,
    localForeignCode,
    nationality,
    domicile,
    holdingsScripless: BigInt(holdingsScripless),
    holdingsScrip: BigInt(holdingsScrip),
    totalHoldingShares: BigInt(totalHoldingShares),
    percentage,
  };
}

async function parsePdfBuffer(buffer: Buffer) {
  const parser = new PDFParser();

  const pdfData = await new Promise<Output>((resolve, reject) => {
    parser.on("pdfParser_dataReady", resolve);
    parser.on("pdfParser_dataError", (error) => {
      if (error instanceof Error) {
        reject(error);
        return;
      }

      reject(error.parserError);
    });
    parser.parseBuffer(buffer);
  });

  return pdfData;
}

export async function parseOwnershipPdfBuffer(buffer: Buffer): Promise<ParsedOwnershipSnapshot> {
  const pdfData = await parsePdfBuffer(buffer);
  const extractedRows: OwnershipParsedRow[] = [];

  for (const page of pdfData.Pages) {
    const clusters: Array<{ y: number; elements: OwnershipPdfElement[] }> = [];

    for (const textItem of page.Texts) {
      const text = decodePdfText(textItem);
      if (!text || text === "No.") {
        continue;
      }

      if (
        OWNERSHIP_IGNORED_TEXT_PARTIALS.some((token) => text.includes(token)) ||
        text.includes("Pemegang Saham") ||
        text.includes("Pendidikan")
      ) {
        continue;
      }

      let cluster = clusters.find((candidate) => Math.abs(candidate.y - textItem.y) <= 0.3);
      if (!cluster) {
        cluster = { y: textItem.y, elements: [] };
        clusters.push(cluster);
      }

      cluster.elements.push({
        text,
        x: textItem.x,
        y: textItem.y,
        w: textItem.w,
      });
    }

    clusters.sort((left, right) => left.y - right.y);

    for (const cluster of clusters) {
      const rowGroups = splitClusterRows(cluster.elements);
      for (const rowElements of rowGroups) {
        const hasDate = rowElements.some((element) => OWNERSHIP_DATE_PATTERN.test(element.text));
        if (!hasDate) {
          continue;
        }

        const row = parseRowElements(rowElements);
        if (row) {
          extractedRows.push(row);
        }
      }
    }
  }

  if (extractedRows.length === 0) {
    throw new Error("No valid ownership rows extracted. PDF format may have changed.");
  }

  const aggregatedRows = new Map<string, OwnershipHolding>();

  for (const row of extractedRows) {
    const snapshotDate = parseOwnershipDateKey(row.dateStr);
    if (!snapshotDate) {
      continue;
    }

    const key = `${snapshotDate}_${buildOwnershipHolderKey(row.stockSymbol, row.investorName)}`;
    const existing = aggregatedRows.get(key);

    if (!existing) {
      aggregatedRows.set(key, {
        snapshotDate,
        stockSymbol: row.stockSymbol,
        issuerName: row.issuerName,
        investorName: normalizeOwnershipInvestorName(row.investorName),
        investorType: row.investorType,
        localForeignCode: row.localForeignCode,
        nationality: row.nationality,
        domicile: row.domicile,
        holdingsScripless: row.holdingsScripless,
        holdingsScrip: row.holdingsScrip,
        totalHoldingShares: row.totalHoldingShares,
        percentage: row.percentage,
      });
      continue;
    }

    existing.holdingsScripless += row.holdingsScripless;
    existing.holdingsScrip += row.holdingsScrip;
    existing.totalHoldingShares += row.totalHoldingShares;
    existing.percentage = Number((existing.percentage + row.percentage).toFixed(6));

    if (existing.investorType === "UNKNOWN" && row.investorType !== "UNKNOWN") {
      existing.investorType = row.investorType;
    }
    if (!existing.nationality && row.nationality) {
      existing.nationality = row.nationality;
    }
    if (!existing.domicile && row.domicile) {
      existing.domicile = row.domicile;
    }
    if (existing.localForeignCode === "U" && row.localForeignCode !== "U") {
      existing.localForeignCode = row.localForeignCode;
    }
  }

  const rows = Array.from(aggregatedRows.values()).sort((left, right) => {
    if (left.stockSymbol !== right.stockSymbol) {
      return left.stockSymbol.localeCompare(right.stockSymbol);
    }

    return left.investorName.localeCompare(right.investorName);
  });

  if (rows.length === 0) {
    throw new Error("No valid ownership rows remained after normalization.");
  }

  const snapshotDate = rows[0].snapshotDate;
  const distinctSnapshotDates = new Set(rows.map((row) => row.snapshotDate));
  if (distinctSnapshotDates.size !== 1) {
    throw new Error("Ownership PDF contains multiple snapshot dates. Expected a single-date report.");
  }

  return {
    snapshotDate,
    rows,
  };
}
