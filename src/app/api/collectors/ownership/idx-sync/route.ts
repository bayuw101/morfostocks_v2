import { createRuntimeWriteRepositories } from "@/features/data-platform/runtime";
import { syncOwnershipFromIdx } from "@/features/ownership/sync-ownership-idx";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let year: number | undefined;

  try {
    const payload = await request.json().catch(() => null) as { year?: unknown } | null;
    const rawYear = payload?.year;
    if (typeof rawYear === "number" && Number.isInteger(rawYear)) year = rawYear;
    if (typeof rawYear === "string" && /^\d{4}$/.test(rawYear)) year = Number(rawYear);
  } catch {
    year = undefined;
  }

  const result = await syncOwnershipFromIdx({
    year,
    repositories: createRuntimeWriteRepositories(),
  });

  if (!result.ok) {
    return Response.json({ message: result.error }, { status: 400 });
  }

  return Response.json(result);
}
