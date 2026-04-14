const { Client } = require('pg');
const fs = require('fs');
const env = fs.readFileSync('.env', 'utf8').split('\n').find(row => row.startsWith('DATABASE_URL='));
const dbUrl = env.substring(env.indexOf('=') + 1).replace(/['"]/g, '');

async function run() {
  const client = new Client({ connectionString: dbUrl });
  await client.connect();
  const res = await client.query("SELECT column_name, data_type FROM information_schema.columns WHERE table_schema = 'market' AND table_name = 'daily_ohlc' ORDER BY ordinal_position");
  console.log(res.rows);
  await client.end();
}
run().catch(console.error);
