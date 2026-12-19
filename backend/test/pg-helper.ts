import { Pool } from 'pg';
import { applySchema } from '../src/db/db.module';

export interface TestDb { pool: Pool; url: string; stop: () => Promise<void>; version: string }

/** Connects to the PostgreSQL server started by test/global-setup.js and applies the schema. */
export async function startTestDb(): Promise<TestDb> {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error('TEST_DATABASE_URL is not set: run the tests through "npm test"');
  const pool = new Pool({ connectionString: url, max: 20 });
  pool.on('error', () => undefined);
  await applySchema(pool);
  const version = (await pool.query('SHOW server_version')).rows[0].server_version as string;
  return { pool, url, version, stop: async () => { try { await pool.end(); } catch { /* already closed by the app lifecycle */ } } };
}

export async function seed(pool: Pool, stock: number) {
  await pool.query('TRUNCATE order_items, orders, products, merchants RESTART IDENTITY CASCADE');
  await pool.query("INSERT INTO merchants (name, approved) VALUES ('Test Bakery', true), ('Pending Shop', false)");
  await pool.query("INSERT INTO products (merchant_id, name, price_cents, stock) VALUES (1,'Bread',50000,$1),(1,'Milk',90000,$1),(2,'Tea',30000,5)", [stock]);
}
