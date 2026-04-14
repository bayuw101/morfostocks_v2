import "server-only";

import { z } from "zod";

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().trim().min(1),
  CLICKHOUSE_URL: z.string().trim().min(1),
  REDIS_URL: z.string().trim().min(1),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

let cachedServerEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedServerEnv) {
    return cachedServerEnv;
  }

  const parsedServerEnv = serverEnvSchema.safeParse({
    DATABASE_URL: process.env.DATABASE_URL,
    CLICKHOUSE_URL: process.env.CLICKHOUSE_URL,
    REDIS_URL: process.env.REDIS_URL,
  });

  if (!parsedServerEnv.success) {
    const issues = parsedServerEnv.error.issues
      .map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
      .join("; ");

    throw new Error(`Invalid server environment configuration: ${issues}`);
  }

  cachedServerEnv = parsedServerEnv.data;
  return cachedServerEnv;
}
