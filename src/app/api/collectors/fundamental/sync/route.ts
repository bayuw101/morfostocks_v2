import { z } from "zod";

import { syncFundamentals } from "@/features/collectors/fundamental/sync-fundamental";
import { createRuntimeWriteRepositories } from "@/features/data-platform/runtime";
import { getBearerToken } from "@/lib/stockbit-auth-server";

export const dynamic = "force-dynamic";

const syncFundamentalRequestSchema = z.object({
  symbols: z.array(z.string().trim().min(1)).min(1).max(3000),
  token: z.string().trim().min(1).optional(),
});

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ message: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = syncFundamentalRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        message: "Invalid fundamental sync payload.",
        issues: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  const authToken = parsed.data.token ?? getBearerToken(request);
  if (!authToken) {
    return Response.json(
      {
        message: "Stockbit access token wajib dikirim lewat body atau Authorization header.",
      },
      { status: 401 },
    );
  }

  try {
    const result = await syncFundamentals({
      symbols: parsed.data.symbols,
      token: authToken,
      repositories: createRuntimeWriteRepositories(),
    });

    return Response.json(result, {
      status: result.ok ? 200 : 207,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Fundamental sync failed unexpectedly.";

    return Response.json({ message }, { status: 500 });
  }
}
