export type OwnershipLocalForeignCode = "D" | "F" | "U";

export type OwnershipChangeType = "added" | "removed" | "increase" | "decrease";

export type OwnershipHolding = {
  snapshotDate: string;
  stockSymbol: string;
  issuerName: string;
  investorName: string;
  investorType: string;
  localForeignCode: OwnershipLocalForeignCode;
  nationality: string;
  domicile: string;
  holdingsScripless: bigint;
  holdingsScrip: bigint;
  totalHoldingShares: bigint;
  percentage: number;
};

export type OwnershipCurrentSnapshot = {
  snapshotDate: string;
  sourceFileName: string;
  sourceFileChecksum: string;
  rows: OwnershipHolding[];
};

export type OwnershipChange = {
  snapshotDate: string;
  stockSymbol: string;
  issuerName: string;
  investorName: string;
  investorType: string;
  localForeignCode: OwnershipLocalForeignCode;
  nationality: string;
  domicile: string;
  changeType: OwnershipChangeType;
  previousHoldingsScripless: bigint;
  newHoldingsScripless: bigint;
  changeHoldingsScripless: bigint;
  previousHoldingsScrip: bigint;
  newHoldingsScrip: bigint;
  changeHoldingsScrip: bigint;
  previousTotalHoldingShares: bigint;
  newTotalHoldingShares: bigint;
  changeTotalHoldingShares: bigint;
  previousPercentage: number;
  newPercentage: number;
  changePercentage: number;
  sourceFileName: string;
  sourceFileChecksum: string;
};

export type OwnershipChangeSummary = {
  added: number;
  removed: number;
  increase: number;
  decrease: number;
};
