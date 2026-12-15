import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { config } from '../../config';
import { badRequest } from '../../lib/errors';
import { parse } from '../../lib/validate';
import { ah } from '../../middleware/asyncHandler';
import { requireAuth, requireRole } from '../../middleware/auth';
import { serializeBill } from '../bills/bills.service';
import { removeQuietly, saveProofImage } from '../proofs/storage';
import * as links from './delivery-link.service';
import { PAGE_HTML, PAGE_JS } from './page';

const tokenParam = z.string().regex(/^[A-Za-z0-9_-]{32}$/, 'Invalid link');

/** Staff: POST /api/v1/bills/:id/delivery-link */
export const staffLinkRouter = Router();
staffLinkRouter.post(
  '/:id/delivery-link',
  requireAuth(),
  requireRole('ADMIN', 'CASHIER'),
  ah(async (req, res) => {
    const { token, expiresAt, bill } = await links.createLink(parse(z.string().uuid(), req.params.id), req.user!);
    const base = config().PUBLIC_URL?.replace(/\/$/, '') || `${req.protocol}://${req.get('host')}`;
    res.json({ url: `${base}/d/${token}`, expiresAt, bill: serializeBill(bill, req.user!) });
  }),
);

/** Hired driver, no login: /api/v1/public/delivery/:token */
export const publicLinkRouter = Router();
publicLinkRouter.use(rateLimit({ windowMs: 15 * 60_000, limit: 120, standardHeaders: 'draft-7', legacyHeaders: false }));

publicLinkRouter.get(
  '/delivery/:token',
  ah(async (req, res) => {
    res.json({ bill: await links.viewByToken(parse(tokenParam, req.params.token)) });
  }),
);

publicLinkRouter.post(
  '/delivery/:token/left',
  ah(async (req, res) => {
    res.json({ bill: await links.leftByToken(parse(tokenParam, req.params.token)) });
  }),
);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config().MAX_UPLOAD_MB * 1024 * 1024, files: 2, fields: 5 },
});

publicLinkRouter.post(
  '/delivery/:token/deliver',
  upload.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'signature', maxCount: 1 },
  ]),
  ah(async (req, res) => {
    const token = parse(tokenParam, req.params.token);
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const photo = files?.photo?.[0];
    const signature = files?.signature?.[0];
    if (!photo || !signature) {
      throw badRequest('PROOF_REQUIRED', 'A delivery photo and the customer signature are both needed');
    }
    const { receivedByName } = parse(z.object({ receivedByName: z.string().trim().max(100).optional() }), req.body);
    const billId = await links.billIdForToken(token); // checks the link before writing to disk
    let photoPath: string | null = null;
    let signaturePath: string | null = null;
    try {
      photoPath = await saveProofImage(billId, 'photo', photo.buffer);
      signaturePath = await saveProofImage(billId, 'signature', signature.buffer);
      const r = await links.deliverByToken(token, { photoPath, signaturePath, receivedByName });
      if (!r.created) {
        await removeQuietly(photoPath);
        await removeQuietly(signaturePath);
      }
      res.json({ bill: r.view });
    } catch (e) {
      await removeQuietly(photoPath);
      await removeQuietly(signaturePath);
      throw e;
    }
  }),
);

/** The page the link opens: GET /d/:token (the script reads the token from the address). */
export const linkPageRouter = Router();
linkPageRouter.get('/d/page.js', (_req, res) => {
  res.type('application/javascript').setHeader('Cache-Control', 'public, max-age=300');
  res.send(PAGE_JS);
});
linkPageRouter.get('/d/:token', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Robots-Tag', 'noindex');
  res.type('html').send(PAGE_HTML);
});
