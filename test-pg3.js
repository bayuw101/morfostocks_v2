const { Client } = require('pg');
require('dotenv').config();
async function run() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  const res = await client.query("SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema IN ('public', 'market') ORDER BY table_schema, table_name");
  console.log(res.rows);
  await client.end();
}
run().catch(console.error);
