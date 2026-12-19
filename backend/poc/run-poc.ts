/* PoC runner. Usage (from backend/): npm run poc
   Starts a real PostgreSQL, runs the experiments defined in poc/PROTOCOL.md, writes ../poc/results/results.json. */
import 'reflect-metadata';
import { Pool } from 'pg';
import * as os from 'os';
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';

// eslint-disable-next-line @typescript-eslint/no-var-requires
const { startServer } = require('../test/pg-server');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]; };
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

type Strategy = 'A_naive' | 'B_for_update' | 'C_atomic_update';

async function order(pool: Pool, s: Strategy, think: number): Promise<boolean> {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    let ok = false;
    if (s === 'A_naive') {
      const r = await c.query('SELECT stock FROM products WHERE id = 1');
      const stock: number = r.rows[0].stock;
      if (think) await sleep(think);
      if (stock >= 1) { await c.query('UPDATE products SET stock = $1 WHERE id = 1', [stock - 1]); ok = true; }
    } else if (s === 'B_for_update') {
      const r = await c.query('SELECT stock FROM products WHERE id = 1 FOR UPDATE');
      if (r.rows[0].stock >= 1) { await c.query('UPDATE products SET stock = stock - 1 WHERE id = 1'); ok = true; }
      if (think) await sleep(think);
    } else {
      const r = await c.query('UPDATE products SET stock = stock - 1 WHERE id = 1 AND stock >= 1');
      ok = r.rowCount === 1;
      if (think) await sleep(think);
    }
    if (ok) await c.query('INSERT INTO orders (customer_id, merchant_id, status, total_cents, address) VALUES (1,1,\'PLACED\',50000,\'Astana\')');
    await c.query('COMMIT');
    return ok;
  } catch (e) { await c.query('ROLLBACK').catch(() => undefined); return false; } finally { c.release(); }
}

async function reset(pool: Pool, stock: number) {
  await pool.query('TRUNCATE order_items, orders, products, merchants RESTART IDENTITY CASCADE');
  await pool.query("INSERT INTO merchants (name, approved) VALUES ('PoC Shop', true)");
  await pool.query('INSERT INTO products (merchant_id, name, price_cents, stock) VALUES (1,\'Bread\',50000,$1)', [stock]);
}

async function main() {
  const srv = await startServer();
  process.env.DATABASE_URL = srv.url;
  const pool = new Pool({ connectionString: srv.url, max: 50 });
  pool.on('error', () => undefined);
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { applySchema } = require('../src/db/db.module');
  await applySchema(pool);
  const version = (await pool.query('SHOW server_version')).rows[0].server_version;

  const env = { node: process.version, os: `${os.type()} ${os.release()}`, cpu: os.cpus()[0]?.model, cores: os.cpus().length, postgres: version, date: new Date().toISOString() };
  const RUNS = 30, CLIENTS = 50, STOCK = 20;
  const q1: any[] = [];
  for (const s of ['A_naive', 'B_for_update', 'C_atomic_update'] as Strategy[]) {
    for (const think of [0, 5]) {
      let violations = 0, maxOversold = 0, sumOversold = 0; const lat: number[] = [];
      for (let run = 0; run < RUNS; run++) {
        await reset(pool, STOCK);
        const res = await Promise.all(Array.from({ length: CLIENTS }, async () => { const t = performance.now(); const ok = await order(pool, s, think); lat.push(performance.now() - t); return ok; }));
        const accepted = res.filter(Boolean).length;
        const final = (await pool.query('SELECT stock FROM products WHERE id = 1')).rows[0].stock as number;
        const stored = (await pool.query('SELECT count(*)::int AS n FROM orders')).rows[0].n as number;
        const oversold = Math.max(0, accepted - STOCK);
        const invariant = accepted + final === STOCK && final >= 0 && stored === accepted;
        if (oversold > 0 || !invariant) violations++;
        maxOversold = Math.max(maxOversold, oversold); sumOversold += oversold;
      }
      q1.push({ strategy: s, thinkMs: think, runs: RUNS, runsWithViolation: violations, maxOversoldUnits: maxOversold, totalOversoldUnits: sumOversold, p95OrderLatencyMs: +pct(lat, 95).toFixed(1) });
      console.log('Q1', s, think, 'violations', violations, '/', RUNS);
    }
  }

  // Q2: real HTTP API
  const { NestFactory } = require('@nestjs/core');
  const { ValidationPipe } = require('@nestjs/common');
  const { AppModule } = require('../src/app.module');
  const app = await NestFactory.create(AppModule, { logger: false });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.listen(0);
  const base = (await app.getUrl()).replace('[::1]', 'localhost');
  const q2: any[] = [];
  for (let run = 1; run <= 5; run++) {
    await reset(pool, 100000);
    await pool.query('UPDATE merchants SET approved = true');
    const TOTAL = 500, CONC = 50; let next = 0, failed = 0; const lat: number[] = [];
    const t0 = performance.now();
    await Promise.all(Array.from({ length: CONC }, async () => {
      while (next < TOTAL) {
        const i = next++;
        const t = performance.now();
        const r = await fetch(`${base}/orders`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-user-id': String(1 + (i % 50)), 'x-role': 'customer' },
          body: JSON.stringify({ merchantId: 1, address: 'Astana, Mangilik El 1', items: [{ productId: 1, quantity: 1 }] }) });
        lat.push(performance.now() - t);
        if (r.status !== 201) failed++;
        await r.arrayBuffer();
      }
    }));
    const secs = (performance.now() - t0) / 1000;
    const stored = (await pool.query('SELECT count(*)::int AS n FROM orders')).rows[0].n as number;
    q2.push({ run, requests: TOTAL, concurrency: CONC, failed, storedOrders: stored, p50Ms: +pct(lat, 50).toFixed(1), p95Ms: +pct(lat, 95).toFixed(1), p99Ms: +pct(lat, 99).toFixed(1), maxMs: +Math.max(...lat).toFixed(1), throughputPerSec: +(TOTAL / secs).toFixed(0) });
    console.log('Q2 run', run, q2[q2.length - 1]);
  }
  await app.close(); await pool.end(); await srv.stop();

  const out = { env, protocol: 'poc/PROTOCOL.md', q1, q2,
    q2Summary: { worstP95Ms: Math.max(...q2.map((r) => r.p95Ms)), meanP95Ms: +mean(q2.map((r) => r.p95Ms)).toFixed(1), totalFailed: q2.reduce((a, r) => a + r.failed, 0), allStored500: q2.every((r) => r.storedOrders === 500) } };
  mkdirSync(join(__dirname, '..', '..', 'poc', 'results'), { recursive: true });
  writeFileSync(join(__dirname, '..', '..', 'poc', 'results', 'results.json'), JSON.stringify(out, null, 2));
  console.log(JSON.stringify(out.q2Summary));
}
main().catch((e) => { console.error(e); process.exit(1); });
