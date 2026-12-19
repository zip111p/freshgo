import { Global, Inject, Injectable, Module, OnModuleDestroy } from '@nestjs/common';
import { Pool } from 'pg';
import { readFileSync } from 'fs';
import { join } from 'path';

export const PG_POOL = 'PG_POOL';

export function createPool(connectionString?: string, max = 20): Pool {
  const pool = new Pool({
    connectionString: connectionString ?? process.env.DATABASE_URL ?? 'postgres://postgres:postgres@localhost:5432/freshgo',
    max,
  });
  // An idle client can be dropped by the server (restart, failover); log instead of crashing the process.
  pool.on('error', (err) => console.error('pg pool error:', err.message));
  return pool;
}

export async function applySchema(pool: Pool): Promise<void> {
  await pool.query(readFileSync(join(__dirname, '..', '..', 'db', 'schema.sql'), 'utf8'));
}

@Injectable()
class DbLifecycle implements OnModuleDestroy {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}
  async onModuleDestroy() {
    try { await this.pool.end(); } catch { /* pool already closed by the owner (tests) */ }
  }
}

@Global()
@Module({
  providers: [{ provide: PG_POOL, useFactory: () => createPool() }, DbLifecycle],
  exports: [PG_POOL],
})
export class DbModule {}
