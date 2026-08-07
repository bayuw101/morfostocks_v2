import { createHash } from "node:crypto";
import type { PostgresCommandExecutor } from "@/features/data-platform/repositories";

function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value as Record<string, unknown>).sort(([a],[b])=>a.localeCompare(b)).map(([key,item])=>`${JSON.stringify(key)}:${stable(item)}`).join(",")}}`;
  return JSON.stringify(value);
}

export async function registerModelExperiment(params:{
  postgres:PostgresCommandExecutor;
  experimentName:string;
  status:"completed"|"failed";
  datasetVersion:string;
  featureSetVersion:string;
  labelSetVersion:string;
  universePolicyVersion:string;
  costModelVersion?:string|null;
  splitVersion:string;
  modelVersion:string;
  codeCommit?:string|null;
  modelConfig:Record<string,unknown>;
  metrics:Record<string,unknown>;
  artifactRefs?:unknown[];
  conclusion?:string|null;
  failureNotes?:string|null;
  promotionStatus?:"rejected"|"candidate"|"shadow"|"production";
}){
 const checksum=createHash("sha256").update(stable({...params,postgres:undefined})).digest("hex");
 const rows=await params.postgres.query<{experiment_id:string}>({text:`INSERT INTO market.model_experiments(experiment_name,status,dataset_version,feature_set_version,label_set_version,universe_policy_version,cost_model_version,split_version,model_version,code_commit,model_config,metrics,artifact_refs,conclusion,failure_notes,experiment_checksum) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12::jsonb,$13::jsonb,$14,$15,$16) ON CONFLICT(experiment_checksum) DO UPDATE SET metrics=EXCLUDED.metrics,conclusion=EXCLUDED.conclusion,failure_notes=EXCLUDED.failure_notes RETURNING experiment_id::text`,values:[params.experimentName,params.status,params.datasetVersion,params.featureSetVersion,params.labelSetVersion,params.universePolicyVersion,params.costModelVersion??null,params.splitVersion,params.modelVersion,params.codeCommit??null,stable(params.modelConfig),stable(params.metrics),stable(params.artifactRefs??[]),params.conclusion??null,params.failureNotes??null,checksum]});
 const experimentId=rows[0]?.experiment_id;if(!experimentId)throw new Error("Experiment registry did not return ID.");
 await params.postgres.execute({text:`INSERT INTO market.model_registry(model_version,experiment_id,promotion_status,metrics) VALUES($1,$2::uuid,$3,$4::jsonb) ON CONFLICT(model_version) DO UPDATE SET experiment_id=EXCLUDED.experiment_id,promotion_status=EXCLUDED.promotion_status,metrics=EXCLUDED.metrics`,values:[params.modelVersion,experimentId,params.promotionStatus??"rejected",stable(params.metrics)]});
 return{experimentId,experimentChecksum:checksum,promotionStatus:params.promotionStatus??"rejected"};
}
