import pg from "pg";

const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const requiredTables = ["categories", "products", "orders", "order_items"];
try {
  const result = await pool.query("select table_name from information_schema.tables where table_schema = 'public' and table_name = any($1::text[])", [requiredTables]);
  const found = new Set(result.rows.map(row => row.table_name));
  const missing = requiredTables.filter(table => !found.has(table));
  if (missing.length) throw new Error(`Missing tables: ${missing.join(", ")}`);
  const catalog = await pool.query("select count(*)::int as count from products");
  console.log(`PostgreSQL verified: ${catalog.rows[0].count} products available; all catalog/order tables are present.`);
} finally {
  await pool.end();
}
