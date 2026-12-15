import crypto from 'node:crypto';
import { Bill, BillStatus } from '@prisma/client';
import { prisma } from '../../lib/db';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { AuthUser } from '../../middleware/auth';
import { FINAL_STATUSES, isHiredDriverBill } from '../bills/bill.state';
import { addEvent, lockBill, reload } from '../bills/bills.service';
import { notifyBill } from '../integrations/notify';

/**
 * One-time delivery link for a hired / outside driver, who has no account.
 * The cashier sends it on WhatsApp; the driver opens it in the phone's browser, taps
 * "Leaving" and then uploads the delivery photo and the customer's signature.
 * Only the sha256 of the token is stored; a new assignment or a cancel ends the link.
 */
export const LINK_HOURS = 48;
const LINK_STATUSES: BillStatus[] = ['ASSIGNED', 'LOADED', 'LEFT'];

const hash = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export async function createLink(id: string, actor: AuthUser) {
  const token = crypto.randomBytes(24).toString('base64url'); // 32 characters
  const expiresAt = new Date(Date.now() + LINK_HOURS * 3600_000);
  await prisma.$transaction(async (tx) => {
    const bill = await lockBill(tx, id);
    if (!isHiredDriverBill(bill)) {
      throw badRequest('NOT_HIRED_DRIVER', 'Delivery links are only for hired / outside drivers');
    }
    if (!LINK_STATUSES.includes(bill.status)) {
      throw conflict('BILL_INVALID_STATUS', `Cannot send a delivery link for a bill that is ${bill.status}`);
    }
    await tx.bill.update({ where: { id }, data: { deliveryLinkHash: hash(token), deliveryLinkExpiresAt: expiresAt } });
    await addEvent(tx, id, actor.id, 'LINK_SENT', { to: bill.hiredDriverName, expiresAt: expiresAt.toISOString() });
  });
  return { token, expiresAt, bill: await reload(id) };
}

const gone = () => notFound('This delivery link has expired or was replaced. Ask the shop to send a new one.');

/** The bill a token points to; refuses expired links and bills no longer with a hired driver. */
async function billForToken(token: string) {
  const bill = await prisma.bill.findUnique({ where: { deliveryLinkHash: hash(token) } });
  if (!bill || !bill.deliveryLinkExpiresAt || bill.deliveryLinkExpiresAt <= new Date() || !isHiredDriverBill(bill)) {
    throw gone();
  }
  return bill;
}

/** What the hired driver sees: no amounts, no staff details. */
export function publicView(b: Bill) {
  return {
    billNo: b.billNo,
    uniqueCode: b.uniqueCode,
    partyName: b.partyName,
    partyPhone: b.partyPhone,
    address: b.address,
    items: b.items,
    vehicleNo: b.tripVehicleNo ?? b.vehicleNo,
    driverName: b.hiredDriverName,
    status: b.status,
    leftAt: b.leftAt,
    deliveredAt: b.deliveredAt,
  };
}

export async function viewByToken(token: string) {
  return publicView(await billForToken(token));
}

/** Locks the bill and checks the token still points to it (it may have been reassigned meanwhile). */
async function lockForToken(tx: Parameters<typeof lockBill>[0], token: string) {
  const found = await billForToken(token);
  const bill = await lockBill(tx, found.id);
  if (bill.deliveryLinkHash !== hash(token)) throw gone();
  return bill;
}

/** "Leaving for delivery". From ASSIGNED the loading is recorded at the same moment. Repeats are fine. */
export async function leftByToken(token: string) {
  let id = '';
  let changed = false;
  await prisma.$transaction(async (tx) => {
    const bill = await lockForToken(tx, token);
    id = bill.id;
    if (bill.status === 'LEFT' || bill.status === 'DELIVERED') return;
    if (bill.status !== 'ASSIGNED' && bill.status !== 'LOADED') {
      throw conflict('BILL_INVALID_STATUS', `This bill is ${bill.status.toLowerCase()}`);
    }
    const now = new Date();
    const meta = { via: 'link', by: bill.hiredDriverName };
    if (bill.status === 'ASSIGNED') {
      await tx.bill.update({ where: { id }, data: { status: 'LOADED', loadedAt: now } });
      await addEvent(tx, id, null, 'LOADED', meta);
    }
    await tx.bill.update({ where: { id }, data: { status: 'LEFT', leftAt: now } });
    await addEvent(tx, id, null, 'LEFT', meta);
    changed = true;
  });
  if (changed) void notifyBill('bill.left', id);
  return publicView(await prisma.bill.findUniqueOrThrow({ where: { id } }));
}

/** Delivery with proof through the link. Returns created: false for a repeat, so the caller deletes the extra files. */
export async function deliverByToken(
  token: string,
  proof: { photoPath: string; signaturePath: string; receivedByName?: string | null },
) {
  let id = '';
  let created = false;
  await prisma.$transaction(async (tx) => {
    const bill = await lockForToken(tx, token);
    id = bill.id;
    if (bill.status === 'DELIVERED') return;
    if (FINAL_STATUSES.includes(bill.status) || !LINK_STATUSES.includes(bill.status)) {
      throw conflict('BILL_INVALID_STATUS', `This bill is ${bill.status.toLowerCase()}`);
    }
    if (bill.status !== 'LEFT') {
      throw conflict('NOT_LEFT_YET', 'Tap "Leaving for delivery" first');
    }
    await tx.billProof.create({
      data: {
        billId: id,
        photoPath: proof.photoPath,
        signaturePath: proof.signaturePath,
        receivedByName: proof.receivedByName || null,
        uploadedById: null,
      },
    });
    await tx.bill.update({ where: { id }, data: { status: 'DELIVERED', deliveredAt: new Date() } });
    await addEvent(tx, id, null, 'DELIVERED', { via: 'link', by: bill.hiredDriverName, proof: 'photo+signature' });
    created = true;
  });
  if (created) void notifyBill('bill.delivered', id);
  return { view: publicView(await prisma.bill.findUniqueOrThrow({ where: { id } })), created, billId: id };
}

/** Bill id for a token, used to name the proof files before the delivery transaction. */
export async function billIdForToken(token: string) {
  return (await billForToken(token)).id;
}
