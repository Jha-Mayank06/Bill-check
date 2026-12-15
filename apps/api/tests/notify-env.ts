// Imported first by integrations.test.ts: turns on the bot webhook, lookup and signed photo links.
export const HOOK_PORT = 45999;
process.env.NOTIFY_WEBHOOK_URL = `http://127.0.0.1:${HOOK_PORT}/hook`;
process.env.NOTIFY_SECRET = 'test-notify-secret-0123456789abcd';
process.env.BOT_API_KEY = 'test-bot-key-0123456789abcdefghij';
process.env.PUBLIC_URL = 'http://public.test';
