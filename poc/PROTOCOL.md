# PoC protocol: concurrent order placement on PostgreSQL

Written before the first run (see git history). Linked requirements: FR-07 (stock reservation), NFR-01 (p95 latency), NFR-03 (consistency).
Linked risk: R-01 (overselling or inconsistent stock under concurrent orders). Linked ADR: ADR-02 (stock reservation strategy).

## Technical questions
- **Q1 (correctness).** When 50 customers each order 1 unit of a product that has 20 units, does the strategy ever sell more than 20 units or leave inconsistent stock?
- **Q2 (performance, SC8).** With the chosen strategy exposed through the real NestJS HTTP API, is the p95 order latency at 50 concurrent customers at most 500 ms, with no failed requests?

## Strategies compared (Q1)
- **A. naive read-then-write:** `SELECT stock`, check in application code, then `UPDATE products SET stock = <computed value>`. Expected to be unsafe; it is the negative control.
- **B. SELECT ... FOR UPDATE:** row lock taken first, then check and update, in one transaction.
- **C. atomic conditional UPDATE:** `UPDATE ... SET stock = stock - q WHERE id = ? AND stock >= q`, in one transaction (the strategy implemented in `OrdersService`).

## Method
- Real PostgreSQL server (embedded-postgres, version recorded in the results), schema `backend/db/schema.sql`, `pg` pool of 50 connections.
- Q1: for each strategy and each think-time condition, 30 independent runs. A run resets stock to 20 and fires 50 simultaneous orders of 1 unit. "Think time" is application work between the stock check and the end of the transaction; conditions: 0 ms and 5 ms (assumption: the real service validates and prices the order inside the transaction).
- Per run record: accepted orders, oversold units = max(0, accepted - 20), final stock, and whether the invariant `accepted + final_stock = 20` and `final_stock >= 0` holds.
- Q2: real NestJS app (`AppModule`), stock 100000, 500 orders of 1 unit with concurrency 50 (a new request starts as soon as one finishes), 5 repeated runs, latency measured by the client around `fetch`. The first 50 requests of each run are kept (no warm-up discarded) to avoid hiding start-up cost.

## Success criteria (fixed before running)
- Q1: strategies B and C: 0 oversold units and the invariant holds in 30/30 runs in both conditions. Strategy A is expected to fail at least once with think time 5 ms; if it does not, report that honestly.
- Q2: p95 <= 500 ms in every run, 0 failed requests, number of stored orders equals 500 in every run.

## Threats to validity (stated in advance)
- Single machine: client and server share 2 CPU cores, so latency is pessimistic for the server but ignores real network delay.
- Embedded PostgreSQL defaults, no tuning, no TLS, no real payment or notification calls.
- One product row (hot row) is the worst case for lock contention; a real catalogue spreads orders over many rows.
- Results show the design is feasible for 50 concurrent customers, not that it scales to production load.
