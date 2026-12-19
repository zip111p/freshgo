import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { Pool } from 'pg';
import { PG_POOL } from '../db/db.module';
import { PlaceOrderDto } from './dto';
import { canTransition, OrderStatus, RESTOCK_ON } from './order-status';

export type Role = 'customer' | 'merchant' | 'admin';
export interface Actor { id: number; role: Role }

@Injectable()
export class OrdersService {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  /**
   * Places an order atomically. Stock is reserved with ONE conditional UPDATE per item
   * ("UPDATE ... WHERE stock >= qty"), so no two concurrent orders can both take the last unit
   * and no explicit row lock is held while the application does other work (requirements FR-07, NFR-03).
   */
  async placeOrder(actor: Actor, dto: PlaceOrderDto) {
    if (actor.role !== 'customer') throw new ForbiddenException('Only customers can place orders');
    const ids = dto.items.map((i) => i.productId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('Duplicate product in order');

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const m = await client.query('SELECT approved FROM merchants WHERE id = $1', [dto.merchantId]);
      if (m.rowCount === 0) throw new NotFoundException('Merchant not found');
      if (!m.rows[0].approved) throw new ConflictException('MERCHANT_NOT_APPROVED');

      let total = 0;
      const lines: { productId: number; quantity: number; price: number }[] = [];
      // Fixed lock order (by product id) prevents deadlocks between concurrent multi-item orders.
      for (const item of [...dto.items].sort((a, b) => a.productId - b.productId)) {
        const r = await client.query(
          `UPDATE products SET stock = stock - $1
            WHERE id = $2 AND merchant_id = $3 AND stock >= $1
        RETURNING price_cents`,
          [item.quantity, item.productId, dto.merchantId],
        );
        if (r.rowCount === 0) {
          const exists = await client.query('SELECT 1 FROM products WHERE id = $1 AND merchant_id = $2', [item.productId, dto.merchantId]);
          if (exists.rowCount === 0) throw new NotFoundException(`Product ${item.productId} not found for this merchant`);
          throw new ConflictException(`INSUFFICIENT_STOCK:${item.productId}`);
        }
        const price: number = r.rows[0].price_cents;
        total += price * item.quantity;
        lines.push({ productId: item.productId, quantity: item.quantity, price });
      }
      const o = await client.query(
        `INSERT INTO orders (customer_id, merchant_id, status, total_cents, address)
         VALUES ($1,$2,'PLACED',$3,$4) RETURNING id, status, total_cents, created_at`,
        [actor.id, dto.merchantId, total, dto.address],
      );
      for (const l of lines) {
        await client.query('INSERT INTO order_items (order_id, product_id, quantity, price_cents) VALUES ($1,$2,$3,$4)',
          [o.rows[0].id, l.productId, l.quantity, l.price]);
      }
      await client.query('COMMIT');
      return { id: o.rows[0].id, status: o.rows[0].status as OrderStatus, totalCents: o.rows[0].total_cents, items: lines };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
  }

  async getOrder(actor: Actor, id: number) {
    const r = await this.pool.query('SELECT * FROM orders WHERE id = $1', [id]);
    if (r.rowCount === 0) throw new NotFoundException('Order not found');
    const o = r.rows[0];
    const isOwner = actor.role === 'customer' && o.customer_id === actor.id;
    const isMerchant = actor.role === 'merchant' && o.merchant_id === actor.id; // PoC stub: merchant user id == merchant id
    if (!(isOwner || isMerchant || actor.role === 'admin')) throw new ForbiddenException('Not your order');
    const items = await this.pool.query('SELECT product_id AS "productId", quantity, price_cents AS "priceCents" FROM order_items WHERE order_id = $1 ORDER BY product_id', [id]);
    return { id: o.id, status: o.status, totalCents: o.total_cents, merchantId: o.merchant_id, items: items.rows };
  }

  async updateStatus(actor: Actor, id: number, to: OrderStatus) {
    if (actor.role !== 'merchant' && actor.role !== 'admin') throw new ForbiddenException('Only merchants can change status');
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const r = await client.query('SELECT status, merchant_id FROM orders WHERE id = $1 FOR UPDATE', [id]);
      if (r.rowCount === 0) throw new NotFoundException('Order not found');
      if (actor.role === 'merchant' && r.rows[0].merchant_id !== actor.id) throw new ForbiddenException('Not your order');
      const from = r.rows[0].status as OrderStatus;
      if (!canTransition(from, to)) throw new ConflictException(`ILLEGAL_TRANSITION:${from}->${to}`);
      await client.query('UPDATE orders SET status = $1 WHERE id = $2', [to, id]);
      if (RESTOCK_ON.includes(to)) {
        await client.query(
          `UPDATE products p SET stock = p.stock + oi.quantity
             FROM order_items oi WHERE oi.order_id = $1 AND oi.product_id = p.id`, [id]);
      }
      await client.query('COMMIT');
      return { id, status: to };
    } catch (e) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw e;
    } finally {
      client.release();
    }
  }
}
