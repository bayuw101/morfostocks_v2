import { createPostgresExecutor } from "./src/features/data-platform/runtime";

async function run() {
  const executor = createPostgresExecutor();
  const res = await executor.query({
    text: "SELECT stats_json, stock_symbol FROM market.fundamental_stats_current LIMIT 1",
    values: []
  });
  console.log(JSON.stringify(res, null, 2));
}

run().catch(console.error);
