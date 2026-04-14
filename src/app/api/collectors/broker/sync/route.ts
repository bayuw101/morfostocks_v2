import { z } from "zod";

import { syncBroker } from "@/features/collectors/broker/sync-broker";
import { createRuntimeWriteRepositories } from "@/features/data-platform/runtime";
import { getBearerToken } from "@/lib/stockbit-auth-server";

export const dynamic = "force-dynamic";

const syncBrokerRequestSchema = z.object({
  brokerCode: z.string().trim().min(1),
  token: z.string().trim().min(1).optional(),
  from: z.string().trim().min(1).optional(),
  to: z.string().trim().min(1).optional(),
});

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ message: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = syncBrokerRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        message: "Invalid broker sync payload.",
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
    const result = await syncBroker({
      brokerCode: parsed.data.brokerCode,
      token: authToken,
      from: parsed.data.from,
      to: parsed.data.to,
      repositories: createRuntimeWriteRepositories(),
    });

    return Response.json(result, {
      status: result.ok ? 200 : 400,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Broker sync failed unexpectedly.";

    return Response.json({ message }, { status: 500 });
  }
}
