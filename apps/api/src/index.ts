import { config } from './config';
import { createApp } from './app';
import { prisma } from './lib/db';
import { logger } from './lib/logger';

const cfg = config(); // fails fast on bad env
const server = createApp().listen(cfg.PORT, () => {
  logger.info({ port: cfg.PORT }, 'Bill Check API listening');
});

async function shutdown(signal: string) {
  logger.info({ signal }, 'shutting down');
  server.close(() => undefined);
  await prisma.$disconnect();
  process.exit(0);
}
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
