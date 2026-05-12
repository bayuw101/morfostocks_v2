const { Client } = require("pg");
const fs = require("fs");

async function run() {
  const neonClient = new Client("postgresql://neondb_owner:npg_J1L4FOvGWfHN@ep-delicate-river-amod4tu5-pooler.c-5.us-east-1.aws.neon.tech/neondb?sslmode=require");
  await neonClient.connect();

  const schemaSql = fs.readFileSync("db/blueprints/postgres/001_core_operational.sql", "utf8");

  // Filter out incompatible commands
  const commands = schemaSql.split(";").map(c => c.trim()).filter(c => c.length > 0);
  
  for (let cmd of commands) {
    if (cmd.includes("timescaledb") || cmd.includes("create_hypertable")) {
      console.log("Skipping incompatible command:", cmd.substring(0, 50) + "...");
      continue;
    }
    
    try {
      console.log("Executing:", cmd.substring(0, 50) + "...");
      await neonClient.query(cmd);
    } catch (err) {
      console.error("Error executing command:", err.message);
    }
  }

  await neonClient.end();
}

run().catch(console.error);
