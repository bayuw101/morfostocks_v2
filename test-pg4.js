const { Client } = require('pg');
const fs = require('fs');
const env = fs.readFileSync('.env.local', 'utf8').split('\n').find(row => row.startsWith('DATABASE_URL='));
const dbUrl = env.substring(env.indexOf('=') + 1).replace(/['"]/g, '');

async function run() {
  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  const res = await client.query("SELECT table_schema, table_name FROM information_schema.tables WHERE table_schema IN ('public', 'market') ORDER BY table_schema, table_name");
  console.log(res.rows);
  await client.end();
}
run().catch(console.error);
