const { Client } = require("pg");

async function migrateTable(localClient, remoteClient, tableName) {
  console.log(`Migrating ${tableName}...`);
  
  const res = await localClient.query(`SELECT * FROM ${tableName}`);
  const rows = res.rows;
  
  if (rows.length === 0) {
    console.log(`No data in ${tableName}`);
    return;
  }

  const columns = Object.keys(rows[0]);
  const columnList = columns.map(c => `"${c}"`).join(", ");
  
  // Use larger batch size for non-JSON or when safe
  const batchSize = 500; 
  for (let i = 0; i < rows.length; i += batchSize) {
    const batch = rows.slice(i, i + batchSize);
    const valuePlaceholders = batch.map((_, rowIndex) => 
      `(${columns.map((_, colIndex) => `$${rowIndex * columns.length + colIndex + 1}`).join(", ")})`
    ).join(", ");
    
    const values = batch.flatMap(row => columns.map(col => {
      const val = row[col];
      if (val !== null && typeof val === 'object' && !(val instanceof Date)) {
        return JSON.stringify(val);
      }
      return val;
    }));
    
    const query = `INSERT INTO ${tableName} (${columnList}) VALUES ${valuePlaceholders} ON CONFLICT DO NOTHING`;
    await remoteClient.query(query, values);
    console.log(`Migrated ${Math.min(i + batch.length, rows.length)} / ${rows.length} rows for ${tableName}`);
  }
}

async function run() {
  const localClient = new Client("postgresql://morfostocks:morfostocks@localhost:5433/morfostocks_v2");
  const remoteClient = new Client("postgresql://neondb_owner:npg_J1L4FOvGWfHN@ep-delicate-river-amod4tu5-pooler.c-5.us-east-1.aws.neon.tech/neondb?sslmode=require");
  
  await localClient.connect();
  await remoteClient.connect();

  const tables = [
    "app.stocks",
    "app.brokers",
    "market.daily_ohlc",
    "market.fundamentals_current",
    "market.fundamental_ratio_series",
    "market.fundamental_stats_current",
    "market.fundamental_dividend_history",
    "market.ownership_current",
    "market.ownership_changes",
    "market.ownership_uploads"
  ];

  for (let table of tables) {
    try {
      await migrateTable(localClient, remoteClient, table);
    } catch (err) {
      console.error(`Error migrating ${table}:`, err.message);
    }
  }

  await localClient.end();
  await remoteClient.end();
}

run().catch(console.error);
