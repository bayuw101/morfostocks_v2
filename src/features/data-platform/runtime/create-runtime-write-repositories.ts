import "server-only";

import { createDataPlatformRepositories } from "@/features/data-platform/repositories";
import { createClickHouseExecutor } from "@/features/data-platform/runtime/clickhouse-executor";
import { createPostgresExecutor } from "@/features/data-platform/runtime/postgres-executor";

export function createRuntimeRepositories() {
  return createDataPlatformRepositories({
    postgres: createPostgresExecutor(),
    clickhouse: createClickHouseExecutor(),
  });
}

export const createRuntimeWriteRepositories = createRuntimeRepositories;
