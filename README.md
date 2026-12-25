# FreshGo

**Project topic:** Development of FreshGo, a direct-ordering web service for small merchants in Astana, using React, NestJS and PostgreSQL

Capstone Project (CP 2026, Astana IT University, 6B06102 Software Engineering). Team: Yelzhan Zhandos, Issa Akhmet, Aron Davlyudov.
Instructor: Gulnaz Zunimova. The project is carried out for the state exam.

FreshGo lets customers order food and groceries directly from small local merchants in Astana. Stack: React (planned), NestJS, PostgreSQL, Docker, GitHub Actions.

## Status (Assignment 2)
| Part | State |
|---|---|
| Thin end-to-end slice: place order (atomic stock reservation), read order, change status with a state machine, restock on reject/cancel | implemented in `backend/src/orders`, 10 acceptance tests + 13 state-machine tests |
| Proof of Concept: concurrent order placement (3 strategies compared, HTTP latency at 50 concurrent customers) | `backend/poc/run-poc.ts`, protocol `poc/PROTOCOL.md`, results `poc/results/results.json` |
| Authentication (PoC uses a header stub, **not secure**), catalogue, React UI, admin | planned, see `docs/backlog.csv` |

## Reproduce (no Docker needed, about 5 minutes)
Requirements: Node.js 22, npm.
```bash
cd backend
npm ci
npm test            # 23 tests; starts a throw-away real PostgreSQL via npm package embedded-postgres
npm run poc         # repeats the PoC experiments and rewrites ../poc/results/results.json (takes ~2 min)
```
Run with Docker instead: `docker compose up --build` (API on http://localhost:3000, PostgreSQL on 5432).
Try the API (identity is a header stub in this PoC):
```bash
curl -X POST localhost:3000/orders -H 'content-type: application/json' -H 'x-user-id: 1' -H 'x-role: customer' \
  -d '{"merchantId":1,"address":"Astana, Mangilik El 1","items":[{"productId":1,"quantity":2}]}'
```
(The Docker database starts empty: insert a merchant with `approved = true` and a product first.)

## Repository map
- `backend/` NestJS application, `db/schema.sql`, tests in `backend/test`
- `poc/` PoC protocol and recorded results
- `docs/` backlog and risk register (CSV), architecture diagrams (Mermaid sources and PNG), `ai-log.md`
- `.github/workflows/ci.yml` CI: type check and tests on every push and pull request

## Rules
No secrets in the repository. Work is done on branches and merged by pull request with a review by another member. AI use is disclosed in `docs/ai-log.md`.
