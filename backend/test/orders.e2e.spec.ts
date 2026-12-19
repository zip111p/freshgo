import 'reflect-metadata';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { PG_POOL } from '../src/db/db.module';
import { seed, startTestDb, TestDb } from './pg-helper';

let db: TestDb; let app: INestApplication; let base: string;
const C = (id = 1) => ({ 'content-type': 'application/json', 'x-user-id': String(id), 'x-role': 'customer' });
const M = (id = 1) => ({ 'content-type': 'application/json', 'x-user-id': String(id), 'x-role': 'merchant' });
const post = (body: unknown, h = C()) => fetch(`${base}/orders`, { method: 'POST', headers: h, body: JSON.stringify(body) });
const order = (items: { productId: number; quantity: number }[], merchantId = 1) => ({ merchantId, address: 'Astana, Mangilik El 1', items });
const stockOf = async (id: number) => (await db.pool.query('SELECT stock FROM products WHERE id=$1', [id])).rows[0].stock as number;

beforeAll(async () => {
  db = await startTestDb();
  const mod = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(PG_POOL).useValue(db.pool).compile();
  app = mod.createNestApplication();
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.listen(0);
  base = (await app.getUrl()).replace('[::1]', 'localhost');
});
afterAll(async () => { await app.close(); await db.stop(); });
beforeEach(async () => { await seed(db.pool, 10); });

describe('AT-01..AT-10 order placement and status workflow', () => {
  it('AT-01 places an order, computes the total and reserves stock', async () => {
    const r = await post(order([{ productId: 1, quantity: 2 }, { productId: 2, quantity: 1 }]));
    expect(r.status).toBe(201);
    const b: any = await r.json();
    expect(b.status).toBe('PLACED');
    expect(b.totalCents).toBe(2 * 50000 + 90000);
    expect(await stockOf(1)).toBe(8);
    expect(await stockOf(2)).toBe(9);
  });

  it('AT-02 rejects an order exceeding stock with 409 and leaves stock unchanged (atomic)', async () => {
    const r = await post(order([{ productId: 2, quantity: 1 }, { productId: 1, quantity: 11 }]));
    expect(r.status).toBe(409);
    expect(await stockOf(1)).toBe(10);
    expect(await stockOf(2)).toBe(10); // the first line was rolled back
    expect((await db.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0].n).toBe(0);
  });

  it('AT-03 validates input (empty items, bad quantity, unknown field) with 400', async () => {
    expect((await post(order([]))).status).toBe(400);
    expect((await post(order([{ productId: 1, quantity: 0 }]))).status).toBe(400);
    expect((await post({ ...order([{ productId: 1, quantity: 1 }]), hack: true })).status).toBe(400);
  });

  it('AT-04 refuses an unapproved merchant and a product of another merchant', async () => {
    expect((await post(order([{ productId: 3, quantity: 1 }], 2))).status).toBe(409);
    expect((await post(order([{ productId: 3, quantity: 1 }], 1))).status).toBe(404);
  });

  it('AT-05 requires an identity (401) and the customer role (403)', async () => {
    expect((await post(order([{ productId: 1, quantity: 1 }]), { 'content-type': 'application/json' } as any)).status).toBe(401);
    expect((await post(order([{ productId: 1, quantity: 1 }]), M())).status).toBe(403);
  });

  it('AT-06 owner and merchant can read the order, another customer cannot', async () => {
    const id = ((await (await post(order([{ productId: 1, quantity: 1 }]))).json()) as any).id;
    expect((await fetch(`${base}/orders/${id}`, { headers: C(1) })).status).toBe(200);
    expect((await fetch(`${base}/orders/${id}`, { headers: M(1) })).status).toBe(200);
    expect((await fetch(`${base}/orders/${id}`, { headers: C(2) })).status).toBe(403);
  });

  it('AT-07 merchant moves an order through the legal lifecycle to DELIVERED', async () => {
    const id = ((await (await post(order([{ productId: 1, quantity: 1 }]))).json()) as any).id;
    for (const s of ['ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED']) {
      const r = await fetch(`${base}/orders/${id}/status`, { method: 'PATCH', headers: M(), body: JSON.stringify({ status: s }) });
      expect(r.status).toBe(200);
    }
  });

  it('AT-08 illegal transition returns 409 and a customer cannot change status', async () => {
    const id = ((await (await post(order([{ productId: 1, quantity: 1 }]))).json()) as any).id;
    const bad = await fetch(`${base}/orders/${id}/status`, { method: 'PATCH', headers: M(), body: JSON.stringify({ status: 'DELIVERED' }) });
    expect(bad.status).toBe(409);
    const cust = await fetch(`${base}/orders/${id}/status`, { method: 'PATCH', headers: C(), body: JSON.stringify({ status: 'ACCEPTED' }) });
    expect(cust.status).toBe(403);
  });

  it('AT-09 rejecting an order returns the reserved stock to the shelf', async () => {
    const id = ((await (await post(order([{ productId: 1, quantity: 4 }]))).json()) as any).id;
    expect(await stockOf(1)).toBe(6);
    const r = await fetch(`${base}/orders/${id}/status`, { method: 'PATCH', headers: M(), body: JSON.stringify({ status: 'REJECTED' }) });
    expect(r.status).toBe(200);
    expect(await stockOf(1)).toBe(10);
  });

  it('AT-10 50 concurrent customers, 20 units in stock: exactly 20 orders succeed, stock never negative', async () => {
    await db.pool.query('UPDATE products SET stock = 20 WHERE id = 1');
    const results = await Promise.all(Array.from({ length: 50 }, (_, i) => post(order([{ productId: 1, quantity: 1 }]), C(i + 1))));
    const codes = results.map((r) => r.status);
    expect(codes.filter((c) => c === 201).length).toBe(20);
    expect(codes.filter((c) => c === 409).length).toBe(30);
    expect(await stockOf(1)).toBe(0);
    expect((await db.pool.query('SELECT count(*)::int AS n FROM orders')).rows[0].n).toBe(20);
  });
});
