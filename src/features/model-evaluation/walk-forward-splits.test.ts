import { describe, expect, it } from "vitest";
import { buildExpandingWalkForwardSplits } from "@/features/model-evaluation/walk-forward-splits";

describe("walk-forward splits", () => {
  it("creates expanding folds with validation and embargo gaps", () => {
    const snapshots = Array.from({ length: 14 }, (_, index) => ({ snapshotId: String(index), decisionDate: `2025-${String(index + 1).padStart(2, "0")}-28` }));
    const folds = buildExpandingWalkForwardSplits({ snapshots, minTrainMonths: 6, validationMonths: 2, testMonths: 2, embargoMonths: 1 });
    expect(folds).toHaveLength(2);
    expect(folds[0]).toMatchObject({ fold: 1, embargoMonths: 1 });
    expect(folds[0]?.train).toHaveLength(6);
    expect(folds[0]?.validation).toHaveLength(2);
    expect(folds[0]?.test).toHaveLength(2);
    expect(folds[1]?.train).toHaveLength(8);
    expect((folds[0]?.validation.at(-1)?.decisionDate ?? "") < (folds[0]?.test[0]?.decisionDate ?? "")).toBe(true);
  });
});
