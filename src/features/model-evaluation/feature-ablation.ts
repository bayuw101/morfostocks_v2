import type { BaselineObservation } from "@/features/stock-ranking/baselines/evaluate-baselines";

export const ABLATION_GROUPS = ["price", "volume", "broker", "sector", "volatility"] as const;
export type AblationGroup = typeof ABLATION_GROUPS[number];

export function ablateObservations(rows:BaselineObservation[],excluded:AblationGroup[]){const set=new Set(excluded);return rows.map(row=>({...row,return5d:set.has("price")?null:row.return5d,return20d:set.has("price")?null:row.return20d,volumeRatio20d:set.has("volume")?null:row.volumeRatio20d,brokerNetToGross5d:set.has("broker")?null:row.brokerNetToGross5d,brokerNetToGross20d:set.has("broker")?null:row.brokerNetToGross20d,sectorRelativeReturn5d:set.has("sector")?null:row.sectorRelativeReturn5d,realizedVolatility20d:set.has("volatility")?null:row.realizedVolatility20d}));}
