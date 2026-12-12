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
   - `SEED_ADMIN_EMP_ID`, `SEED_ADMIN_NAME`, `SEED_ADMIN_PASSWORD`
5. **Domain:** set the subdomain (e.g. `billcheck.<your-domain>`) and let Coolify issue HTTPS.
6. Deploy. Migrations run on start (`prisma migrate deploy`).
7. **First admin:** open the app's terminal in Coolify and run `node dist/seed.js` once.
   It creates the admin from the `SEED_ADMIN_*` variables (only if no admin exists).
   The admin must change the password on first login. Then remove `SEED_ADMIN_PASSWORD`.
8. Check `https://<subdomain>/health` returns `{"status":"ok","db":"ok"}`.

Security: the VPS is shared, so keep the Postgres port closed to the internet, limit SSH access,
and never commit `.env` files. The import key only goes into the sync agent's config on the shop PC.
