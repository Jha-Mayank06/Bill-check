import crypto from 'node:crypto';
import { config } from '../../config';
import { prisma } from '../../lib/db';
import { logger } from '../../lib/logger';
import { signedProofPhotoUrl } from './signed-proof';

/**
 * Tells the WhatsApp bot (n8n) when a load leaves and when it is delivered, so the customer gets
 * "On the way" and "Delivered" messages. Runs after the bill's transaction has committed and never
 * blocks or fails the driver's request. Up to 3 tries; the bot dedupes on eventId.
 */
export type NotifyEvent = 'bill.left' | 'bill.delivered';

const RETRY_MS = process.env.NODE_ENV === 'test' ? [0, 10, 20] : [0, 5_000, 30_000];

export function notifyBill(event: NotifyEvent, billId: string) {
  const { NOTIFY_WEBHOOK_URL, NOTIFY_SECRET } = config();
  if (!NOTIFY_WEBHOOK_URL || !NOTIFY_SECRET) return Promise.resolve(false);
  return send(event, billId, NOTIFY_WEBHOOK_URL, NOTIFY_SECRET).catch((e) => {
    logger.error({ err: e, event, billId }, 'notify failed');
    return false;
  });
}

export async function buildPayload(event: NotifyEvent, billId: string) {
  const b = await prisma.bill.findUniqueOrThrow({
    where: { id: billId },
    include: { driver: { select: { name: true } }, proof: true },
  });
  return {
    event,
    eventId: crypto.randomUUID(),
    sentAt: new Date().toISOString(),
    bill: {
      billNo: b.billNo,
      uniqueCode: b.uniqueCode,
      partyName: b.partyName,
      partyPhone: b.partyPhone,
      address: b.address,
      vehicleNo: b.tripVehicleNo ?? b.vehicleNo,
      driverName: b.driver?.name ?? b.hiredDriverName,
      driverPhone: b.driver ? null : b.hiredDriverPhone,
      items: b.items,
      leftAt: b.leftAt,
      deliveredAt: b.deliveredAt,
      receivedByName: b.proof?.receivedByName ?? null,
      proofPhotoUrl: event === 'bill.delivered' && b.proof ? signedProofPhotoUrl(b.id, b.proof.photoPath) : null,
    },
  };
}

async function send(event: NotifyEvent, billId: string, url: string, secret: string) {
  const body = JSON.stringify(await buildPayload(event, billId));
  const signature = 'sha256=' + crypto.createHmac('sha256', secret).update(body).digest('hex');
  for (const [i, delay] of RETRY_MS.entries()) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-billcheck-event': event, 'x-billcheck-signature': signature },
        body,
        signal: AbortSignal.timeout(10_000),
      });
      if (res.ok) return true;
      logger.warn({ event, billId, status: res.status, attempt: i + 1 }, 'notify webhook refused');
      // 4xx (e.g. bad signature) won't get better by retrying; 5xx (Meta failed) might.
      if (res.status < 500) return false;
    } catch (e) {
      logger.warn({ event, billId, attempt: i + 1, err: (e as Error).message }, 'notify webhook unreachable');
    }
  }
  logger.error({ event, billId }, 'notify gave up after 3 tries');
  return false;
}
