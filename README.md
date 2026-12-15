# Bill Check

Delivery-bill tracking for Anand Marbles. Each delivery bill made in BUSY 21 is followed from the
counter to the customer: driver assigned → loaded → left → delivered, with a photo and the
customer's signature as proof, and every step timestamped.

## Parts

| Part | Where it runs | Status |
|---|---|---|
| `apps/api`: Node + Express + PostgreSQL API | VPS (Coolify) | **Stage A: done** |
| `packages/shared`: zod schemas shared by API, app and agent | – | done |
| `apps/sync-agent`: BUSY sync agent (Python, reads BUSY's Access database read-only) | Main shop PC | **built, mapping to confirm on-site** |
| `apps/mobile`: Android app (Expo) for Admin, Cashier, Driver, with a demo mode | Staff phones | **built; APK needs Expo account + API address** |

```
Main PC (BUSY 21, Access) ── sync agent, read-only, every 2–5 min ──HTTPS──► API on VPS ──► PostgreSQL + photos
Android app on staff phones ───────────────────────────────────────HTTPS──► API on VPS
```

## Run locally

Needs Node 20+ and PostgreSQL (or Docker for `docker compose up -d`).

```bash
npm install
cp .env.example apps/api/.env        # then edit the secrets
npm run db:migrate                   # create tables
npm run db:seed                      # first admin (+ demo staff if SEED_DEMO=true)
npm run dev:api                      # http://localhost:4000/health
npm run demo:import -w @bill-check/api   # send fake BUSY bills (needs API_URL and IMPORT_API_KEY)
```

## Tests

```bash
createdb billcheck_test   # once; or set TEST_DATABASE_URL
npm test
```

## Docs

- [docs/API.md](docs/API.md): endpoints and the bill status flow
- [docs/DEPLOY.md](docs/DEPLOY.md): putting the API on the VPS with Coolify
