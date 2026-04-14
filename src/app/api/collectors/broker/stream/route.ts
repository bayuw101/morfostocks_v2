import { z } from "zod";

import { syncBrokerBatch } from "@/features/collectors/broker/sync-broker-batch";
import {
  validateStockbitToken,
} from "@/features/collectors/shared/stockbit-collector";
import { createRuntimeWriteRepositories, createPostgresExecutor } from "@/features/data-platform/runtime";
import { getBearerToken } from "@/lib/stockbit-auth-server";

export const dynamic = "force-dynamic";

const streamBrokerRequestSchema = z.object({
  token: z.string().trim().min(1).optional(),
  from: z.string().trim().min(1).optional(),
  to: z.string().trim().min(1).optional(),
  forceRewrite: z.boolean().optional(),
});

type BrokerUniverseRow = {
  code: string;
};

async function listBrokerUniverse() {
  const executor = createPostgresExecutor();
  const rows = await executor.query<BrokerUniverseRow>({
    text: `
      SELECT brokers.code
      FROM app.brokers AS brokers
      WHERE COALESCE(brokers.is_active, TRUE) = TRUE
      ORDER BY
        CASE WHEN brokers.top_rank IS NULL THEN 1 ELSE 0 END,
        brokers.top_rank ASC NULLS LAST,
        brokers.code ASC
    `,
    values: [],
  });

  return rows.map((row) => row.code.trim().toUpperCase()).filter(Boolean);
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return Response.json({ message: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = streamBrokerRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        message: "Invalid broker stream payload.",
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

  const tokenValidation = await validateStockbitToken(authToken);
  if (!tokenValidation.ok) {
    return Response.json(
      {
        message: tokenValidation.error,
      },
      { status: tokenValidation.status },
    );
  }

  const brokerCodes = await listBrokerUniverse();
  if (brokerCodes.length === 0) {
    return Response.json(
      {
        message: "Broker universe kosong. Jalankan Reference sync terlebih dulu.",
      },
      { status: 409 },
    );
  }

  const repositories = createRuntimeWriteRepositories();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      function sendEvent(data: object) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      }

      try {
        await syncBrokerBatch({
          brokerCodes,
          token: authToken,
          from: parsed.data.from,
          to: parsed.data.to,
          forceRewrite: parsed.data.forceRewrite ?? false,
          repositories,
          onProgress(event) {
            sendEvent(event);
          },
        });
      } catch (error) {
        sendEvent({
          type: "broker_error",
          brokerCode: "",
          current: 0,
          total: brokerCodes.length,
          error: error instanceof Error ? error.message : "Broker stream failed unexpectedly.",
          fatal: true,
        });
        sendEvent({
          type: "done",
          total: brokerCodes.length,
          completed: 0,
          successCount: 0,
          skippedCount: 0,
          errorCount: 1,
          results: [],
        });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
