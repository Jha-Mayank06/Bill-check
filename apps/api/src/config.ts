import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(16),
  ACCESS_TOKEN_TTL_SEC: z.coerce.number().int().positive().default(15 * 60),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  /** Shared secret the BUSY sync agent sends in the X-Import-Key header. */
  IMPORT_API_KEY: z.string().min(24),
  /** Bills from these invoice series are imported (comma-separated, e.g. "PRS"). Empty = all. */
  IMPORT_BRANCHES: z.string().default(''),
  /** If no import arrives for this long, the app shows a warning. */
  IMPORT_STALE_MINUTES: z.coerce.number().int().positive().default(15),
  UPLOAD_DIR: z.string().default('./uploads'),
  MAX_UPLOAD_MB: z.coerce.number().positive().default(8),
  CORS_ORIGIN: z.string().optional(),
  /** Public address of this API, used in delivery links for hired drivers (e.g. https://billcheck.example.com). */
  PUBLIC_URL: z.string().url().optional(),
  /** WhatsApp bot (n8n) webhook for "On the way" / "Delivered" messages. Off when empty. */
  NOTIFY_WEBHOOK_URL: z.string().url().optional(),
  /** Key for the X-BillCheck-Signature HMAC on webhook calls. Needed with NOTIFY_WEBHOOK_URL. */
  NOTIFY_SECRET: z.string().min(24).optional(),
  /** Key the WhatsApp bot sends in X-Bot-Key to look up delivery status. Lookup is off when empty. */
  BOT_API_KEY: z.string().min(24).optional(),
  LOG_LEVEL: z.string().default('info'),
  TZ_DISPLAY: z.string().default('Asia/Kolkata'),
});

export type Config = z.infer<typeof envSchema>;

let cached: Config | null = null;

export function config(): Config {
  if (!cached) {
    const parsed = envSchema.safeParse(process.env);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new Error(`Invalid environment: ${issues}`);
    }
    if (parsed.data.NOTIFY_WEBHOOK_URL && !parsed.data.NOTIFY_SECRET) {
      throw new Error('Invalid environment: NOTIFY_SECRET is needed with NOTIFY_WEBHOOK_URL');
    }
    cached = parsed.data;
  }
  return cached;
}

export function importBranches(): string[] {
  return config()
    .IMPORT_BRANCHES.split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
}
