import crypto from 'node:crypto';
import { NextFunction, Request, Response, Router } from 'express';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { importPayloadSchema } from '@bill-check/shared';
import { config } from '../../config';
import { ah } from '../../middleware/asyncHandler';
import { requireAuth, requireRole } from '../../middleware/auth';
import { unauthorized } from '../../lib/errors';
import { parse } from '../../lib/validate';
import { importBills, importStatus } from './imports.service';

export const importRouter = Router();

function requireImportKey(req: Request, _res: Response, next: NextFunction) {
  const given = Buffer.from(String(req.headers['x-import-key'] || ''));
  const expected = Buffer.from(config().IMPORT_API_KEY);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return next(unauthorized('IMPORT_KEY_INVALID', 'Invalid import key'));
  }
  next();
}

const importLimiter = rateLimit({
  windowMs: 60_000,
  limit: 30,
  skip: () => process.env.NODE_ENV === 'test',
});

// Called by the BUSY sync agent on the shop's main PC. An empty list works as a heartbeat.
importRouter.post(
  '/bills',
  importLimiter,
  requireImportKey,
  express.json({ limit: '5mb' }),
  ah(async (req, res) => {
    res.json(await importBills(parse(importPayloadSchema, req.body)));
  }),
);

// Shown in the app so staff know if bills have stopped coming in.
importRouter.get(
  '/status',
  requireAuth(),
  requireRole('ADMIN', 'CASHIER'),
  ah(async (_req, res) => {
    res.json(await importStatus());
  }),
);
