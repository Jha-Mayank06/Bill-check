import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import pinoHttp from 'pino-http';
import crypto from 'node:crypto';
import { config } from './config';
import { prisma } from './lib/db';
import { logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { authRouter } from './modules/auth/auth.routes';
import { billsRouter } from './modules/bills/bills.routes';
import { linkPageRouter, publicLinkRouter, staffLinkRouter } from './modules/delivery-link/delivery-link.routes';
import { importRouter } from './modules/imports/imports.routes';
import { integrationsRouter, proofPublicRouter } from './modules/integrations/integrations.routes';
import { driversRouter, usersRouter } from './modules/users/users.routes';

export function redactLinkTokens(url: string | undefined) {
  return url
    ?.replace(/\/(d|delivery)\/[A-Za-z0-9_-]{20,}/g, '/$1/[token]')
    .replace(/([?&]sig=)[^&]*/g, '$1[sig]');
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1); // behind Coolify's reverse proxy
  app.disable('x-powered-by');
  app.use(helmet());
  // The Android app doesn't send an Origin; CORS only matters if a browser ever calls the API.
  app.use(cors({ origin: config().CORS_ORIGIN ? config().CORS_ORIGIN!.split(',') : false }));
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req.headers['x-request-id'] as string) || crypto.randomUUID(),
      autoLogging: { ignore: (req) => req.url === '/health' },
      // Delivery-link tokens are in the address: never write them to the logs.
      serializers: {
        req: (req: { url?: string }) => ({ ...req, url: redactLinkTokens(req.url) }),
      },
    }),
  );

  app.get('/health', async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ status: 'ok', db: 'ok' });
    } catch {
      res.status(503).json({ status: 'error', db: 'down' });
    }
  });

  const api = express.Router();
  // Import has its own larger body limit, so it is mounted before the default JSON parser.
  api.use('/import', importRouter);
  api.use(express.json({ limit: '200kb' }));
  api.use('/auth', authRouter);
  api.use('/users', usersRouter);
  api.use('/drivers', driversRouter);
  api.use('/bills', staffLinkRouter);
  api.use('/bills', billsRouter);
  api.use('/public', proofPublicRouter);
  api.use('/public', publicLinkRouter);
  api.use('/integrations', integrationsRouter);
  app.use('/api/v1', api);
  app.use(linkPageRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
