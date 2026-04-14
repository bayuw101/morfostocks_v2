import { NextResponse } from "next/server";
import { z } from "zod";

const stockbitServerEnvSchema = z.object({
  STOCKBIT_API_BASE: z.string().url().default("https://exodus.stockbit.com"),
});

const stockbitServerEnv = stockbitServerEnvSchema.parse({
  STOCKBIT_API_BASE: process.env.STOCKBIT_API_BASE,
});

export const STOCKBIT_API_BASE = stockbitServerEnv.STOCKBIT_API_BASE;

const STOCKBIT_DEFAULT_HEADERS = {
  Accept: "application/json, text/plain, */*",
  Referer: "https://stockbit.com/",
  Origin: "https://stockbit.com",
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36",
};

const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

function withTimeoutSignal(timeoutMs: number) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => {
    controller.abort(new DOMException(`Request timed out after ${timeoutMs}ms.`, "TimeoutError"));
  }, timeoutMs);

  return {
    signal: controller.signal,
    cleanup: () => clearTimeout(timeoutId),
  };
}

export function getBearerToken(request: Request) {
  const authorization = request.headers.get("authorization") || "";
  if (!authorization.toLowerCase().startsWith("bearer ")) {
    return null;
  }

  const token = authorization.slice(7).trim();
  return token || null;
}

export async function proxyStockbitJsonRequest({
  url,
  method = "GET",
  authToken,
  body,
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
}: {
  url: string;
  method?: "GET" | "POST";
  authToken?: string | null;
  body?: unknown;
  timeoutMs?: number;
}) {
  const { signal, cleanup } = withTimeoutSignal(timeoutMs);

  try {
    const response = await fetch(url, {
      method,
      cache: "no-store",
      signal,
      headers: {
        ...STOCKBIT_DEFAULT_HEADERS,
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });

    const text = await response.text();
    let payload: unknown = null;

    try {
      payload = text ? JSON.parse(text) : {};
    } catch {
      payload = {
        message: text || response.statusText,
      };
    }

    return NextResponse.json(payload, { status: response.status });
  } catch (error) {
    const isTimeout =
      error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    const message = isTimeout
      ? `Stockbit request timed out after ${timeoutMs}ms.`
      : error instanceof Error
        ? error.message
        : "Stockbit request failed.";

    return NextResponse.json(
      {
        message,
        url,
      },
      { status: isTimeout ? 504 : 500 },
    );
  } finally {
    cleanup();
  }
}
