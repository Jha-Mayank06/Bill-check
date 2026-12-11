import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  assignSchema,
  cancelSchema,
  closeWithoutProofSchema,
  listBillsQuerySchema,
} from '@bill-check/shared';
import { config } from '../../config';
import { ah } from '../../middleware/asyncHandler';
import { requireAuth, requireRole } from '../../middleware/auth';
import { badRequest, notFound } from '../../lib/errors';
import { parse } from '../../lib/validate';
import { removeQuietly, resolveStored, saveProofImage } from '../proofs/storage';
import * as bills from './bills.service';

export const billsRouter = Router();
billsRouter.use(requireAuth());

const idParam = z.string().uuid();

billsRouter.get(
  '/',
  ah(async (req, res) => {
    res.json(await bills.listBills(req.user!, parse(listBillsQuerySchema, req.query)));
  }),
);

billsRouter.get(
  '/:id',
  ah(async (req, res) => {
    const b = await bills.getBillForViewer(parse(idParam, req.params.id), req.user!);
    res.json({ bill: bills.serializeBill(b, req.user!) });
  }),
);

billsRouter.get(
  '/:id/events',
  ah(async (req, res) => {
    res.json({ data: await bills.listEvents(parse(idParam, req.params.id), req.user!) });
  }),
);

billsRouter.post(
  '/:id/assign',
  requireRole('ADMIN', 'CASHIER'),
  ah(async (req, res) => {
    const { driverId } = parse(assignSchema, req.body);
    const b = await bills.assignDriver(parse(idParam, req.params.id), driverId, req.user!);
    res.json({ bill: bills.serializeBill(b, req.user!) });
  }),
);

billsRouter.post(
  '/:id/loaded',
  requireRole('DRIVER'),
  ah(async (req, res) => {
    const b = await bills.markLoaded(parse(idParam, req.params.id), req.user!);
    res.json({ bill: bills.serializeBill(b, req.user!) });
  }),
);

billsRouter.post(
  '/:id/left',
  requireRole('DRIVER'),
  ah(async (req, res) => {
    const b = await bills.markLeft(parse(idParam, req.params.id), req.user!);
    res.json({ bill: bills.serializeBill(b, req.user!) });
  }),
);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config().MAX_UPLOAD_MB * 1024 * 1024, files: 2, fields: 5 },
});

const deliverBody = z.object({ receivedByName: z.string().trim().max(100).optional() });

// multipart/form-data: photo (JPEG/PNG), signature (PNG/JPEG), receivedByName (optional)
billsRouter.post(
  '/:id/deliver',
  requireRole('DRIVER'),
  upload.fields([
    { name: 'photo', maxCount: 1 },
    { name: 'signature', maxCount: 1 },
  ]),
  ah(async (req, res) => {
    const id = parse(idParam, req.params.id);
    const files = req.files as Record<string, Express.Multer.File[]> | undefined;
    const photo = files?.photo?.[0];
    const signature = files?.signature?.[0];
    if (!photo || !signature) {
      throw badRequest('PROOF_REQUIRED', 'A delivery photo and the customer signature are both needed');
    }
    const { receivedByName } = parse(deliverBody, req.body);
    // Check access before writing anything to disk.
    await bills.getBillForViewer(id, req.user!);
    let photoPath: string | null = null;
    let signaturePath: string | null = null;
    try {
      photoPath = await saveProofImage(id, 'photo', photo.buffer);
      signaturePath = await saveProofImage(id, 'signature', signature.buffer);
      const result = await bills.deliverWithProof(id, req.user!, {
        photoPath,
        signaturePath,
        receivedByName,
      });
      if (!result.created) {
        await removeQuietly(photoPath);
        await removeQuietly(signaturePath);
      }
      res.json({ bill: bills.serializeBill(result.bill, req.user!) });
    } catch (e) {
      await removeQuietly(photoPath);
      await removeQuietly(signaturePath);
      throw e;
    }
  }),
);

billsRouter.get(
  '/:id/proof/:kind',
  ah(async (req, res) => {
    const kind = parse(z.enum(['photo', 'signature']), req.params.kind);
    const b = await bills.getBillForViewer(parse(idParam, req.params.id), req.user!);
    if (!b.proof) throw notFound('No proof for this bill');
    const rel = kind === 'photo' ? b.proof.photoPath : b.proof.signaturePath;
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.sendFile(resolveStored(rel));
  }),
);

billsRouter.post(
  '/:id/cancel',
  requireRole('ADMIN', 'CASHIER'),
  ah(async (req, res) => {
    const { reason } = parse(cancelSchema, req.body);
    const b = await bills.cancelBill(parse(idParam, req.params.id), reason, req.user!);
    res.json({ bill: bills.serializeBill(b, req.user!) });
  }),
);

billsRouter.post(
  '/:id/close-without-proof',
  requireRole('ADMIN'),
  ah(async (req, res) => {
    const { reason } = parse(closeWithoutProofSchema, req.body);
    const b = await bills.closeWithoutProof(parse(idParam, req.params.id), reason, req.user!);
    res.json({ bill: bills.serializeBill(b, req.user!) });
  }),
);
