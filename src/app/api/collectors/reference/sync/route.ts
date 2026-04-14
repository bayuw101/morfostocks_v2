import { z } from "zod";

import { syncReferenceUniverse } from "@/features/collectors/reference/sync-reference-universe";
import { createRuntimeWriteRepositories } from "@/features/data-platform/runtime";
import { getBearerToken } from "@/lib/stockbit-auth-server";

export const dynamic = "force-dynamic";

const syncReferenceRequestSchema = z.object({
  token: z.string().trim().min(1).optional(),
  from: z.string().trim().min(1).optional(),
  to: z.string().trim().min(1).optional(),
  brokerLimit: z.number().int().min(1).max(10).optional(),
});

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ message: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = syncReferenceRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        message: "Invalid reference sync payload.",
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
    const result = await syncReferenceUniverse({
      token: authToken,
      from: parsed.data.from,
      to: parsed.data.to,
      brokerLimit: parsed.data.brokerLimit,
      repositories: createRuntimeWriteRepositories(),
    });

    return Response.json(result, {
      status: result.ok ? 200 : 400,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Reference universe sync failed unexpectedly.";

    return Response.json({ message }, { status: 500 });
  }
}
