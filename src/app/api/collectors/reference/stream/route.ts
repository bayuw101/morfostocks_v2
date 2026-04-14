import { z } from "zod";

import { syncReferenceUniverse } from "@/features/collectors/reference/sync-reference-universe";
import { validateStockbitToken } from "@/features/collectors/shared/stockbit-collector";
import { createRuntimeWriteRepositories } from "@/features/data-platform/runtime";
import { getBearerToken } from "@/lib/stockbit-auth-server";

export const dynamic = "force-dynamic";

const streamReferenceRequestSchema = z.object({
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

  const parsed = streamReferenceRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        message: "Invalid reference stream payload.",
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

  const repositories = createRuntimeWriteRepositories();
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      function sendEvent(data: object) {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(data)}\n\n`));
      }

      try {
        const result = await syncReferenceUniverse({
          token: authToken,
          from: parsed.data.from,
          to: parsed.data.to,
          brokerLimit: parsed.data.brokerLimit,
          repositories,
          onProgress(event) {
            sendEvent(event);
          },
        });

        sendEvent({
          type: "done",
          ...result,
        });
      } catch (error) {
        sendEvent({
          type: "done",
          ok: false,
          error: error instanceof Error ? error.message : "Reference stream failed unexpectedly.",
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
