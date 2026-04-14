import { createRuntimeRepositories } from "@/features/data-platform/runtime";

export const dynamic = "force-dynamic";

function normalizeLimit(value: string | null, fallback: number) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback;
  }

  return Math.max(1, Math.min(Math.floor(parsed), 500));
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const limit = normalizeLimit(url.searchParams.get("limit"), 50);
  const latestLimit = normalizeLimit(url.searchParams.get("latestLimit"), 120);
  const windowMinutes = normalizeLimit(url.searchParams.get("windowMinutes"), 15);
  const symbol = url.searchParams.get("symbol")?.trim() || undefined;
  const now = new Date();
  const since = new Date(now.getTime() - windowMinutes * 60_000).toISOString();

  const repositories = createRuntimeRepositories();
  const [ranking, latestTrades] = await Promise.all([
    repositories.netPressureRead.getRanking({
      limit,
      since,
      symbol,
    }),
    repositories.netPressureRead.getLatestTrades({
      limit: latestLimit,
      symbol,
      from: since,
    }),
  ]);

  return Response.json({
    generatedAt: now.toISOString(),
    windowMinutes,
    ranking,
    latestTrades,
  });
}
