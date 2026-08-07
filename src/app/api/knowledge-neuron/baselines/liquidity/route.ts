import { z } from "zod";
import { createPostgresExecutor } from "@/features/data-platform/runtime";
import { evaluateLiquidityScenarios } from "@/features/model-evaluation/evaluate-liquidity-scenarios";
const schema=z.object({baseline:z.enum(["momentum_20d","sector_neutral_momentum","flow_aware_swing_v0","normalized_swing_v1"]),topK:z.number().int().min(1).max(100).optional().default(20)});
export async function POST(request:Request){const parsed=schema.safeParse(await request.json().catch(()=>null));if(!parsed.success)return Response.json({message:"Invalid payload."},{status:400});return Response.json({ok:true,...await evaluateLiquidityScenarios({postgres:createPostgresExecutor(),...parsed.data})});}
