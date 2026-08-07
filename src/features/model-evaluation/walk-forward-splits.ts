export type DatedSnapshot = { snapshotId: string; decisionDate: string };
export type WalkForwardFold = {
  fold: number;
  train: DatedSnapshot[];
  validation: DatedSnapshot[];
  test: DatedSnapshot[];
  embargoMonths: number;
};

export function buildExpandingWalkForwardSplits(params: {
  snapshots: DatedSnapshot[];
  minTrainMonths?: number;
  validationMonths?: number;
  testMonths?: number;
  embargoMonths?: number;
}): WalkForwardFold[] {
  const snapshots = [...params.snapshots].sort((a, b) => a.decisionDate.localeCompare(b.decisionDate));
  const minTrain = Math.max(3, params.minTrainMonths ?? 6);
  const validationMonths = Math.max(1, params.validationMonths ?? 2);
  const testMonths = Math.max(1, params.testMonths ?? 2);
  const embargo = Math.max(0, params.embargoMonths ?? 1);
  const folds: WalkForwardFold[] = [];
  let testStart = minTrain + validationMonths + embargo;

  while (testStart + testMonths <= snapshots.length) {
    const validationEnd = testStart - embargo;
    const validationStart = validationEnd - validationMonths;
    folds.push({
      fold: folds.length + 1,
      train: snapshots.slice(0, validationStart),
      validation: snapshots.slice(validationStart, validationEnd),
      test: snapshots.slice(testStart, testStart + testMonths),
      embargoMonths: embargo,
    });
    testStart += testMonths;
  }
  return folds;
}
