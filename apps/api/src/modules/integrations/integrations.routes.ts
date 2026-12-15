import crypto from 'node:crypto';
import { NextFunction, Request, Response, Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { normalizeIndianMobile } from '@bill-check/shared';
import { config } from '../../config';
import { prisma } from '../../lib/db';
import { badRequest, notFound, unauthorized } from '../../lib/errors';
import { parse } from '../../lib/validate';
import { ah } from '../../middleware/asyncHandler';
import { resolveStored } from '../proofs/storage';
import { checkProofSignature } from './signed-proof';

/** For the WhatsApp bot: GET /api/v1/integrations/bills?phone=… with X-Bot-Key. */
export const integrationsRouter = Router();
integrationsRouter.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));

function requireBotKey(req: Request, _res: Response, next: NextFunction) {
  const key = config().BOT_API_KEY;
  if (!key) return next(notFound('Route not found'));
  const given = Buffer.from(String(req.headers['x-bot-key'] || ''));
  const expected = Buffer.from(key);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) {
    return next(unauthorized('BOT_KEY_INVALID', 'Invalid bot key'));
  }
  next();
}

integrationsRouter.get(
  '/bills',
  requireBotKey,
  ah(async (req, res) => {
    const { phone } = parse(z.object({ phone: z.string().max(20) }), req.query);
    const p = normalizeIndianMobile(phone);
    if (!p) throw badRequest('INVALID_PHONE', 'Give a 10-digit Indian mobile number');
    const rows = await prisma.bill.findMany({
      where: { partyPhone: p, status: { not: 'CANCELLED' }, billedAt: { gte: new Date(Date.now() - 7 * 86400_000) } },
      include: { driver: { select: { name: true } } },
      orderBy: { billedAt: 'desc' },
      take: 10,
    });
    res.json({
      data: rows.map((b) => ({
        billNo: b.billNo,
        uniqueCode: b.uniqueCode,
        status: b.status,
        billedAt: b.billedAt,
        leftAt: b.leftAt,
        deliveredAt: b.deliveredAt,
        vehicleNo: b.tripVehicleNo ?? b.vehicleNo,
        driverName: b.driver?.name ?? b.hiredDriverName,
      })),
    });
  }),
);

/** Signed public delivery photo, linked from the "Delivered" WhatsApp message. */
export const proofPublicRouter = Router();
proofPublicRouter.get(
  '/proof/:billId/photo.:ext',
  ah(async (req, res) => {
    const billId = parse(z.string().uuid(), req.params.billId);
    parse(z.enum(['jpg', 'png']), req.params.ext);
    const { exp, sig } = parse(z.object({ exp: z.coerce.number(), sig: z.string().max(100) }), req.query);
    if (!checkProofSignature(billId, exp, sig)) throw notFound('Photo not found or link expired');
    const proof = await prisma.billProof.findUnique({ where: { billId } });
    if (!proof) throw notFound('Photo not found or link expired');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.sendFile(resolveStored(proof.photoPath));
  }),
);
