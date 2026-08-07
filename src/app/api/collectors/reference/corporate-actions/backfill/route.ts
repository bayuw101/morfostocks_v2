import { z } from "zod";

import { syncCorporateActionBackfill } from "@/features/collectors/reference/sync-corporate-action-backfill";
import { createRuntimeWriteRepositories } from "@/features/data-platform/runtime";
import { getBearerToken } from "@/lib/stockbit-auth-server";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  token: z.string().trim().min(1).optional(),
  symbols: z.array(z.string()).max(1100).optional(),
});

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return Response.json({ message: "Invalid request payload." }, { status: 400 });
  const token = parsed.data.token ?? getBearerToken(request);
  if (!token) return Response.json({ message: "Stockbit access token required." }, { status: 401 });

  const result = await syncCorporateActionBackfill({
    token,
    symbols: parsed.data.symbols,
    repositories: createRuntimeWriteRepositories(),
  });
  return Response.json(result, { status: result.ok ? 200 : 400 });
}
