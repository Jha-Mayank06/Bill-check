# Bill Check: notes for Claude Code

- npm workspaces monorepo: `packages/shared` (zod schemas/enums), `apps/api` (Express + Prisma + Postgres).
- `apps/sync-agent`: Python (stdlib + pyodbc) agent for the shop PC; tests: `cd apps/sync-agent && python -m unittest discover -s tests`.
- `apps/mobile`: Expo SDK 58 + Expo Router app (routes in `src/app`). Demo mode (`src/api/demo.ts`) when `EXPO_PUBLIC_API_URL` is empty; keep it in step with the API rules. Type-check: `npx tsc --noEmit` in `apps/mobile`.
- Build shared before the API: `npm run build -w @bill-check/shared`.
- Type-check: `npm run typecheck`. Tests: `npm test` (needs Postgres; test DB `billcheck_test`, reset by jest globalSetup).
- New DB change: edit `apps/api/prisma/schema.prisma`, then `npm run db:migrate -- --name <change>`.
- Rules that must hold:
  - Bills only come from the BUSY import (`POST /api/v1/import/bills`, `X-Import-Key`). No manual bill entry.
  - Only bills with a Vehicle No. are delivery bills; others are skipped.
  - Status moves forward only (see `apps/api/src/modules/bills/bill.state.ts`); other moves return 409.
  - Every bill change happens in one transaction with a `bill_events` row; the bill row is locked with `FOR UPDATE`.
  - Server time only; store UTC, show IST.
  - Drivers never see amounts (`grandTotal`) and only see their own lots (404 for others).
  - Hired / outside drivers have no account: staff do their steps, or they use the one-time delivery link (`/d/:token`, only its sha256 is stored; tokens are redacted from request logs).
  - The vehicle is chosen per trip at assign (`tripVehicleNo`); nothing ties a vehicle to a driver account.
  - Never log passwords, tokens or the import key.
