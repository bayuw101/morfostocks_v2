import { createHash } from "node:crypto";

import type { DataPlatformRepositories } from "@/features/data-platform/repositories";
import { syncOwnershipUpload, type SyncOwnershipUploadResult } from "@/features/ownership/sync-ownership-upload";

const IDX_OWNERSHIP_LIST_URL =
  "https://www.idx.co.id/primary/list/id/perusahaan-tercatat/data-kepemilikan-saham/?lang=id&start=0&length=9999";
const IDX_ORIGIN = "https://www.idx.co.id";

type IdxOwnershipCandidate = {
  title: string;
  fileName: string;
  url: string;
  sortKey: string;
};

export type SyncOwnershipIdxResult = {
  ok: true;
  year: number;
  discoveredCount: number;
  skippedCount: number;
  importedCount: number;
  failedCount: number;
  imports: SyncOwnershipUploadResult[];
  skipped: Array<{ fileName: string; reason: string }>;
  failures: Array<{ fileName: string; error: string }>;
} | {
  ok: false;
  error: string;
};

function normalizeText(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim();
}

function resolveIdxUrl(value: string) {
  if (/^https?:\/\//i.test(value)) return value;
  if (value.startsWith("//")) return `https:${value}`;
  if (value.startsWith("/")) return `${IDX_ORIGIN}${value}`;
  return `${IDX_ORIGIN}/${value}`;
}

function flattenStrings(value: unknown): string[] {
  if (typeof value === "string" || typeof value === "number") return [String(value)];
  if (Array.isArray(value)) return value.flatMap(flattenStrings);
  if (value && typeof value === "object") return Object.values(value).flatMap(flattenStrings);
  return [];
}

function getRows(payload: unknown): unknown[] {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== "object") return [];
  const record = payload as Record<string, unknown>;
  for (const key of ["data", "Data", "results", "Results", "items", "Items"]) {
    if (Array.isArray(record[key])) return record[key] as unknown[];
  }
  return [];
}

function inferSortKey(candidate: Pick<IdxOwnershipCandidate, "title" | "fileName" | "url">) {
  const source = `${candidate.title} ${candidate.fileName} ${candidate.url}`;
  const yearMonth = source.match(/(20\d{2})[-_/ ]?(0?[1-9]|1[0-2])/);
  if (yearMonth) return `${yearMonth[1]}-${yearMonth[2].padStart(2, "0")}`;

  const pengMonth = source.match(/peng[-_ ](0?[1-9]|1[0-2])[-_ ]/i);
  if (pengMonth) return `9999-${pengMonth[1].padStart(2, "0")}`;

  return source.toLowerCase();
}

function parseIdxOwnershipCandidates(payload: unknown) {
  const candidates = new Map<string, IdxOwnershipCandidate>();

  for (const row of getRows(payload)) {
    const strings = flattenStrings(row);
    const haystack = strings.join(" ").toLowerCase();
    if (!haystack.includes("kepemilikan") && !haystack.includes("satu-persen") && !haystack.includes("1%")) {
      continue;
    }

    for (const rawUrl of strings.filter((item) => /\.xlsx(?:\?|$)/i.test(item))) {
      const url = resolveIdxUrl(rawUrl);
      const fileName = decodeURIComponent(url.split("?")[0]?.split("/").pop() || "ownership-idx.xlsx");
      const title = strings.find((item) => /kepemilikan|1%|satu persen|satu-persen/i.test(item)) ?? fileName;
      const candidate = { title: normalizeText(title), fileName, url, sortKey: "" };
      candidate.sortKey = inferSortKey(candidate);
      candidates.set(url, candidate);
    }
  }

  return Array.from(candidates.values()).sort((left, right) => {
    const bySortKey = left.sortKey.localeCompare(right.sortKey);
    return bySortKey === 0 ? left.fileName.localeCompare(right.fileName) : bySortKey;
  });
}

async function fetchIdxJson(year: number) {
  const response = await fetch(`${IDX_OWNERSHIP_LIST_URL}&year=${year}`, {
    headers: {
      accept: "application/json, text/plain, */*",
      referer: "https://www.idx.co.id/id/perusahaan-tercatat/data-kepemilikan-saham/",
      "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
    },
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`IDX list request failed: HTTP ${response.status}. Situs IDX kemungkinan sedang memblokir request otomatis (Cloudflare).`);
  }

  return response.json() as Promise<unknown>;
}

async function downloadXlsx(candidate: IdxOwnershipCandidate) {
  const response = await fetch(candidate.url, {
    headers: {
      accept: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,*/*",
      referer: "https://www.idx.co.id/id/perusahaan-tercatat/data-kepemilikan-saham/",
      "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
    },
    cache: "no-store",
  });

  if (!response.ok) throw new Error(`Download failed: HTTP ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

export async function syncOwnershipFromIdx(params: {
  year?: number;
  repositories: Pick<DataPlatformRepositories, "reference" | "ownership">;
}): Promise<SyncOwnershipIdxResult> {
  try {
    const year = params.year ?? new Date().getFullYear();
    const candidates = parseIdxOwnershipCandidates(await fetchIdxJson(year));
    const imports: SyncOwnershipUploadResult[] = [];
    const skipped: Array<{ fileName: string; reason: string }> = [];
    const failures: Array<{ fileName: string; error: string }> = [];

    for (const candidate of candidates) {
      try {
        const buffer = await downloadXlsx(candidate);
        const checksum = createHash("sha256").update(buffer).digest("hex");
        const existing = await params.repositories.ownership.findUploadByChecksum(checksum);
        if (existing) {
          skipped.push({ fileName: candidate.fileName, reason: `already imported as ${existing.snapshot_date}` });
          continue;
        }

        const result = await syncOwnershipUpload({
          fileName: candidate.fileName,
          buffer,
          repositories: params.repositories,
        });
        imports.push(result);
        if (!result.ok) failures.push({ fileName: candidate.fileName, error: result.error });
      } catch (error) {
        failures.push({ fileName: candidate.fileName, error: error instanceof Error ? error.message : "Unknown IDX import error" });
      }
    }

    return {
      ok: true,
      year,
      discoveredCount: candidates.length,
      skippedCount: skipped.length,
      importedCount: imports.filter((item) => item.ok).length,
      failedCount: failures.length,
      imports,
      skipped,
      failures,
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "IDX ownership sync gagal." };
  }
}
