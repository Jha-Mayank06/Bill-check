# Deploying the API on the VPS (Coolify)

1. **Database:** in Coolify, add a PostgreSQL 16 resource. Turn on scheduled backups, and copy
   them off the VPS (S3-compatible storage in Coolify's backup settings).
2. **App:** add a new resource from this GitHub repo, build pack **Dockerfile** (repo root).
   Port `4000`. Health check path `/health`.
3. **Persistent storage:** mount a volume at `/data/uploads` (delivery photos and signatures).
4. **Environment variables** (see `.env.example`):
   - `DATABASE_URL` = the internal URL of the Postgres resource
   - `JWT_ACCESS_SECRET`, `IMPORT_API_KEY`: long random strings (`openssl rand -base64 48`)
   - `PUBLIC_URL`: the API's public address (e.g. `https://billcheck.example.com`), used in delivery links for hired drivers
   - `IMPORT_BRANCHES=PRS` (main shop series; confirm on-site)
   - `SEED_ADMIN_EMP_ID`, `SEED_ADMIN_NAME`, `SEED_ADMIN_PASSWORD`: the first admin, created on the
     first start (skipped once an admin exists). The admin must change the password on first login.
   - WhatsApp bot (optional until the bot is live): `NOTIFY_WEBHOOK_URL` (the bot's
     `/webhook/billcheck-notify` address), `NOTIFY_SECRET` and `BOT_API_KEY` (long random strings,
     the same values go into the bot as `BILLCHECK_NOTIFY_SECRET` and `BILLCHECK_BOT_KEY`).
5. **Domain:** set the subdomain (e.g. `billcheck.<your-domain>`) and let Coolify issue HTTPS.
6. Deploy. Migrations and the first-admin step run on start.
7. After the first login works, remove `SEED_ADMIN_PASSWORD` from the variables.
8. Check `https://<subdomain>/health` returns `{"status":"ok","db":"ok"}`.

Security: the VPS is shared, so keep the Postgres port closed to the internet, limit SSH access,
and never commit `.env` files. The import key only goes into the sync agent's config on the shop PC.
