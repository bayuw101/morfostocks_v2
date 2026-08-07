import { z } from "zod";

import { createBrokerFlowReadRepository } from "@/features/data-platform/repositories";
import { createClickHouseExecutor, createPostgresExecutor } from "@/features/data-platform/runtime";
import { buildAndPersistNeuronDataset } from "@/features/neuron-dataset/build-and-persist-dataset";

export const dynamic = "force-dynamic";

const schema = z.object({
  decisionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  decisionTs: z.string().datetime({ offset: true }),
  includeLabels: z.boolean().optional().default(false),
  holdingSessions: z.number().int().min(1).max(120).optional().default(20),
});

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ message: "Invalid dataset build payload.", issues: parsed.error.issues }, { status: 400 });
  }

  try {
    const postgres = createPostgresExecutor();
    const result = await buildAndPersistNeuronDataset({
      postgres,
      brokerFlow: createBrokerFlowReadRepository(createClickHouseExecutor()),
      decisionDate: parsed.data.decisionDate,
      decisionTs: parsed.data.decisionTs,
      includeLabels: parsed.data.includeLabels,
      holdingSessions: parsed.data.holdingSessions,
    });
    return Response.json({ ok: true, ...result });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "Dataset build failed." }, { status: 500 });
  }
}
