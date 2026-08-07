import { describe, expect, it } from "vitest";
import { predictLinearRanker, trainLinearRanker } from "@/features/market-models/train-linear-ranker";
import type { BaselineObservation } from "@/features/stock-ranking/baselines/evaluate-baselines";

function row(symbol:string, momentum:number, outcome:number):BaselineObservation{return{symbol,eligible:true,sector:"A",return5d:momentum,return20d:momentum,volumeRatio20d:1,brokerNetToGross5d:0,brokerNetToGross20d:0,sectorRelativeReturn5d:momentum,medianDailyValue20d:1e9,realizedVolatility20d:20,realizedSectorExcessReturn20d:outcome};}
describe("linear ranker",()=>{it("learns a positive relationship without future preprocessing",()=>{const rows=[row("A",-2,-4),row("B",-1,-2),row("C",1,2),row("D",2,4)];const model=trainLinearRanker({rows,ridgeLambda:.01});expect(predictLinearRanker(model,row("X",3,0))).toBeGreaterThan(predictLinearRanker(model,row("Y",-3,0)));expect(model.version).toBe("linear_ridge_ranker_v0");});});
