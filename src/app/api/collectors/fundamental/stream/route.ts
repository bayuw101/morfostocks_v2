import { z } from "zod";

import { syncFundamentals } from "@/features/collectors/fundamental/sync-fundamental";
import { validateStockbitToken } from "@/features/collectors/shared/stockbit-collector";
import { createRuntimeWriteRepositories } from "@/features/data-platform/runtime";
import { getBearerToken } from "@/lib/stockbit-auth-server";

export const dynamic = "force-dynamic";

const streamFundamentalRequestSchema = z.object({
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

  const parsed = streamFundamentalRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      {
        message: "Invalid fundamental stream payload.",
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
        await syncFundamentals({
          symbols: parsed.data.symbols,
          token: authToken,
          repositories,
          onProgress(event) {
            sendEvent(event);
          },
        });
      } catch (error) {
        sendEvent({
          type: "done",
          total: parsed.data.symbols.length,
          completed: 0,
          successCount: 0,
          skippedCount: 0,
          errorCount: parsed.data.symbols.length > 0 ? 1 : 0,
          snapshotDate: null,
          results: [],
          error: error instanceof Error ? error.message : "Fundamental stream failed unexpectedly.",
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
