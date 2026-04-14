import { STOCKBIT_API_BASE } from "@/lib/stockbit-auth-server";

const REQUEST_RETRY_BASE_DELAY_MS = 1_500;
const REQUEST_RETRY_MAX_DELAY_MS = 8_000;
const MAX_REQUEST_RETRIES = 4;
const TASK_RETRY_BASE_DELAY_MS = 1_000;
const TASK_RETRY_MAX_DELAY_MS = 8_000;
const DEFAULT_TASK_MAX_ATTEMPTS = 3;

export const MARKET_CLOSE_HOUR_JAKARTA = 16;

export function getStockbitApiBase() {
  return STOCKBIT_API_BASE;
}

export function parseDateInput(input: string): Date {
  return /^\d{4}-\d{2}-\d{2}$/.test(input)
    ? new Date(`${input}T00:00:00.000Z`)
    : new Date(input);
}

export function toDateKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function toJakartaDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function getJakartaHour(date: Date): number {
  return Number(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      hour12: false,
    }).format(date),
  );
}

export function isWeekend(date: Date): boolean {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

export function eachUtcDate(start: Date, end: Date): Date[] {
  const dates: Date[] = [];
  const cursor = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()));
  const boundary = Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate());

  while (cursor.getTime() <= boundary) {
    dates.push(new Date(cursor));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  return dates;
}

export function subtractUtcDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() - days);
  return result;
}

export function chunk<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];

  for (let index = 0; index < items.length; index += size) {
    result.push(items.slice(index, index + size));
  }

  return result;
}

export function buildStockbitHeaders(token: string) {
  return {
    Authorization: `Bearer ${token}`,
    Referer: "https://stockbit.com/",
    "User-Agent":
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
  };
}

function sleep(milliseconds: number) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function resolveRetryDelay(params: {
  attempt: number;
  baseDelayMs: number;
  maxDelayMs: number;
}) {
  const exponentialDelay = params.baseDelayMs * 2 ** Math.max(0, params.attempt - 1);
  return Math.min(params.maxDelayMs, exponentialDelay);
}

export async function fetchWithRetry(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch,
  options: {
    timeoutMs?: number;
  } = {},
) {
  for (let attempt = 1; attempt <= MAX_REQUEST_RETRIES; attempt += 1) {
    try {
      const requestInit = options.timeoutMs
        ? {
            ...init,
            signal: AbortSignal.timeout(options.timeoutMs),
          }
        : init;

      const response = await fetchImpl(url, requestInit);

      if (response.status === 401 || response.status === 403) {
        return response;
      }

      if (response.ok) {
        return response;
      }
    } catch {}

    if (attempt < MAX_REQUEST_RETRIES) {
      await sleep(
        resolveRetryDelay({
          attempt,
          baseDelayMs: REQUEST_RETRY_BASE_DELAY_MS,
          maxDelayMs: REQUEST_RETRY_MAX_DELAY_MS,
        }),
      );
    }
  }

  return null;
}

export async function fetchWithRetryOrThrow(
  url: string,
  init: RequestInit,
  fetchImpl: typeof fetch,
  failureMessage = `Failed after retries: ${url}`,
  options: {
    timeoutMs?: number;
  } = {},
) {
  const response = await fetchWithRetry(url, init, fetchImpl, options);

  if (!response) {
    throw new Error(failureMessage);
  }

  return response;
}

export type CollectorTaskRetryOptions = {
  maxAttempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  shouldRetry?: (error: unknown, attempt: number) => boolean;
};

export async function retryCollectorTask<T>(
  run: () => Promise<T>,
  options: CollectorTaskRetryOptions = {},
): Promise<T> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? DEFAULT_TASK_MAX_ATTEMPTS);
  const baseDelayMs = Math.max(0, options.baseDelayMs ?? TASK_RETRY_BASE_DELAY_MS);
  const maxDelayMs = Math.max(baseDelayMs, options.maxDelayMs ?? TASK_RETRY_MAX_DELAY_MS);
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await run();
    } catch (error) {
      lastError = error;
      const canRetry =
        attempt < maxAttempts &&
        (options.shouldRetry ? options.shouldRetry(error, attempt) : true);

      if (!canRetry) {
        throw error;
      }

      await sleep(
        resolveRetryDelay({
          attempt,
          baseDelayMs,
          maxDelayMs,
        }),
      );
    }
  }

  throw (lastError instanceof Error ? lastError : new Error("Collector task failed after retries."));
}

export async function mapWithConcurrency<T, TResult>(
  items: T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<TResult>,
): Promise<TResult[]> {
  const normalizedConcurrency = Math.max(1, Math.min(concurrency, items.length || 1));
  const results = new Array<TResult>(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (true) {
      const currentIndex = nextIndex;
      nextIndex += 1;

      if (currentIndex >= items.length) {
        return;
      }

      results[currentIndex] = await worker(items[currentIndex] as T, currentIndex);
    }
  }

  await Promise.all(Array.from({ length: normalizedConcurrency }, () => runWorker()));

  return results;
}

export async function validateStockbitToken(
  token: string,
  fetchImpl: typeof fetch = fetch,
) {
  try {
    const response = await fetchWithRetryOrThrow(
      `${getStockbitApiBase()}/auth/websocket/key`,
      {
        method: "GET",
        cache: "no-store",
        headers: buildStockbitHeaders(token),
      },
      fetchImpl,
      "Stockbit token validation failed after retries.",
      {
        timeoutMs: 8_000,
      },
    );

    if (response.ok) {
      return { ok: true as const };
    }

    if (response.status === 401 || response.status === 403) {
      return {
        ok: false as const,
        status: response.status,
        error: "Login session is no longer valid. Please login again.",
      };
    }

    return {
      ok: false as const,
      status: response.status,
      error: `Stockbit token validation failed with HTTP ${response.status}.`,
    };
  } catch (error) {
    return {
      ok: false as const,
      status: 500,
      error: error instanceof Error ? error.message : "Stockbit token validation failed.",
    };
  }
}
