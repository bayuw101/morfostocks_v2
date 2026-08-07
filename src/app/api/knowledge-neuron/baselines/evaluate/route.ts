import { z } from "zod";

import { createPostgresExecutor } from "@/features/data-platform/runtime";
import { evaluateBaseline } from "@/features/stock-ranking/baselines/evaluate-baselines";
import { loadBaselineDataset } from "@/features/stock-ranking/baselines/load-baseline-dataset";

const schema = z.object({
  snapshotId: z.string().uuid(),
  baseline: z.enum(["momentum_20d", "sector_neutral_momentum", "flow_aware_swing_v0", "normalized_swing_v1"]),
  topK: z.number().int().min(1).max(100).optional().default(20),
});

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Invalid baseline evaluation payload." }, { status: 400 });
  try {
    const observations = await loadBaselineDataset({ postgres: createPostgresExecutor(), snapshotId: parsed.data.snapshotId });
    const result = evaluateBaseline({ observations, baseline: parsed.data.baseline, topK: parsed.data.topK });
    return Response.json({ ok: true, ...result, predictions: result.predictions.slice(0, parsed.data.topK) });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "Baseline evaluation failed." }, { status: 500 });
  }
}
