import { z } from "zod";
import { createPostgresExecutor } from "@/features/data-platform/runtime";
import { evaluateSnapshotSeries } from "@/features/model-evaluation/evaluate-snapshot-series";

const schema = z.object({
  baseline: z.enum(["momentum_20d", "sector_neutral_momentum", "flow_aware_swing_v0", "normalized_swing_v1"]),
  topK: z.number().int().min(1).max(100).optional().default(20),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  minMedianDailyValue: z.number().nonnegative().optional().default(0),
});

export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ message: "Invalid series evaluation payload." }, { status: 400 });
  try {
    return Response.json({ ok: true, ...await evaluateSnapshotSeries({ postgres: createPostgresExecutor(), ...parsed.data }) });
  } catch (error) {
    return Response.json({ message: error instanceof Error ? error.message : "Series evaluation failed." }, { status: 500 });
  }
}
