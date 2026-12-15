import { Bill, BillProof, BillStatus, Prisma, User } from '@prisma/client';
import { prisma, Tx } from '../../lib/db';
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors';
import { minutesBetween } from '../../lib/time';
import { AuthUser } from '../../middleware/auth';
import { notifyBill } from '../integrations/notify';
import { AssignInput } from '@bill-check/shared';
import { BillAction, cashierMayCancel, FINAL_STATUSES, isHiredDriverBill, STATUS_ORDER, TRANSITIONS } from './bill.state';

type Person = Pick<User, 'id' | 'empId' | 'name'>;
export type BillWithRelations = Bill & {
  driver: Person | null;
  assignedBy: Person | null;
  proof: BillProof | null;
};

export const billInclude = {
  driver: { select: { id: true, empId: true, name: true } },
  assignedBy: { select: { id: true, empId: true, name: true } },
  proof: true,
} satisfies Prisma.BillInclude;

/** Shape sent to the app. Amounts only go to Admin. */
export function serializeBill(b: BillWithRelations, viewer: AuthUser) {
  return {
    id: b.id,
    uniqueCode: b.uniqueCode,
    billNo: b.billNo,
    branch: b.branch,
    billedAt: b.billedAt,
    partyName: b.partyName,
    partyPhone: b.partyPhone,
    address: b.address,
    salesman: b.salesman,
    // Vehicle used for this trip (chosen at assign), else the one typed in BUSY.
    vehicleNo: b.tripVehicleNo ?? b.vehicleNo,
    busyVehicleNo: b.vehicleNo,
    vehicleHired: b.vehicleHired,
    items: b.items,
    grandTotal: viewer.role === 'ADMIN' && b.grandTotal !== null ? Number(b.grandTotal) : undefined,
    status: b.status,
    driver: b.driver,
    hiredDriver: b.hiredDriverName ? { name: b.hiredDriverName, phone: b.hiredDriverPhone } : null,
    deliveryLinkActive:
      viewer.role !== 'DRIVER' && !!b.deliveryLinkHash && !!b.deliveryLinkExpiresAt && b.deliveryLinkExpiresAt > new Date(),
    deliveryLinkExpiresAt: viewer.role !== 'DRIVER' && b.deliveryLinkHash ? b.deliveryLinkExpiresAt : null,
    assignedBy: b.assignedBy,
    createdAt: b.createdAt,
    assignedAt: b.assignedAt,
    loadedAt: b.loadedAt,
    leftAt: b.leftAt,
    deliveredAt: b.deliveredAt,
    cancelledAt: b.cancelledAt,
    cancelReason: b.cancelReason,
    closedWithoutProofReason: b.closedWithoutProofReason,
    proof: b.proof
      ? {
          photoUrl: `/api/v1/bills/${b.id}/proof/photo`,
          signatureUrl: `/api/v1/bills/${b.id}/proof/signature`,
          receivedByName: b.proof.receivedByName,
          uploadedAt: b.proof.createdAt,
        }
      : null,
    // Clock starts when the bill is made in BUSY.
    totalMinutes: minutesBetween(b.billedAt, b.deliveredAt),
    travelMinutes: minutesBetween(b.leftAt, b.deliveredAt),
  };
}

function scopeWhere(viewer: AuthUser): Prisma.BillWhereInput {
  // Cashiers handle every imported bill (they assign drivers); drivers see only their own lots.
  return viewer.role === 'DRIVER' ? { driverId: viewer.id } : {};
}

export async function listBills(
  viewer: AuthUser,
  f: {
    status?: BillStatus;
    active?: 'true' | 'false';
    from?: string;
    to?: string;
    driverId?: string;
    branch?: string;
    q?: string;
    page: number;
    limit: number;
  },
) {
  const and: Prisma.BillWhereInput[] = [scopeWhere(viewer)];
  if (f.status) and.push({ status: f.status });
  if (f.active === 'true') and.push({ status: { notIn: FINAL_STATUSES } });
  if (f.active === 'false') and.push({ status: { in: FINAL_STATUSES } });
  if (f.from || f.to) {
    and.push({
      billedAt: { gte: f.from ? new Date(f.from) : undefined, lte: f.to ? new Date(f.to) : undefined },
    });
  }
  if (f.driverId) and.push({ driverId: f.driverId });
  if (f.branch) and.push({ branch: f.branch.toUpperCase() });
  if (f.q) {
    const q = f.q;
    and.push({
      OR: [
        { billNo: { contains: q, mode: 'insensitive' } },
        { uniqueCode: { contains: q, mode: 'insensitive' } },
        { partyName: { contains: q, mode: 'insensitive' } },
        { partyPhone: { contains: q.replace(/\D/g, '') || q } },
        { vehicleNo: { contains: q, mode: 'insensitive' } },
        { tripVehicleNo: { contains: q.toUpperCase().replace(/[\s-]/g, ''), mode: 'insensitive' } },
        { hiredDriverName: { contains: q, mode: 'insensitive' } },
      ],
    });
  }
  const where = { AND: and };
  const [total, rows] = await prisma.$transaction([
    prisma.bill.count({ where }),
    prisma.bill.findMany({
      where,
      include: billInclude,
      orderBy: { billedAt: 'desc' },
      skip: (f.page - 1) * f.limit,
      take: f.limit,
    }),
  ]);
  return { data: rows.map((b) => serializeBill(b, viewer)), page: f.page, limit: f.limit, total };
}

export async function getBillForViewer(id: string, viewer: AuthUser) {
  const b = await prisma.bill.findUnique({ where: { id }, include: billInclude });
  // A driver asking for someone else's lot gets 404, so ids can't be probed.
  if (!b || (viewer.role === 'DRIVER' && b.driverId !== viewer.id)) throw notFound('Bill not found');
  return b;
}

export async function listEvents(id: string, viewer: AuthUser) {
  await getBillForViewer(id, viewer);
  const events = await prisma.billEvent.findMany({
    where: { billId: id },
    orderBy: { createdAt: 'asc' },
    include: { actor: { select: { id: true, empId: true, name: true, role: true } } },
  });
  return events.map((e) => ({
    id: e.id,
    event: e.event,
    meta: e.meta,
    actor: e.actor, // null = BUSY import
    createdAt: e.createdAt,
  }));
}

/** Locks the bill row for the rest of the transaction. */
export async function lockBill(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM bills WHERE id = ${id}::uuid FOR UPDATE`;
  const b = await tx.bill.findUnique({ where: { id } });
  if (!b) throw notFound('Bill not found');
  return b;
}

function checkAllowed(action: BillAction, bill: Bill, actor: AuthUser) {
  const rule = TRANSITIONS[action];
  if (!rule.roles.includes(actor.role)) throw forbidden();
  if (actor.role === 'DRIVER' && bill.driverId !== actor.id) throw notFound('Bill not found');
  if (actor.role !== 'DRIVER' && (action === 'loaded' || action === 'left' || action === 'deliver') && !isHiredDriverBill(bill)) {
    throw forbidden('Only the assigned driver can do this step');
  }
  if (FINAL_STATUSES.includes(bill.status)) {
    throw conflict('BILL_FINALIZED', `This bill is already ${bill.status.toLowerCase()}`);
  }
  if (!rule.from.includes(bill.status)) {
    throw conflict('BILL_INVALID_STATUS', `Cannot ${action} a bill that is ${bill.status}`);
  }
}

export async function addEvent(tx: Tx, billId: string, actorId: string | null, event: string, meta?: object) {
  await tx.billEvent.create({
    data: { billId, actorId, event, meta: meta as Prisma.InputJsonValue | undefined },
  });
}

export async function reload(id: string) {
  return prisma.bill.findUniqueOrThrow({ where: { id }, include: billInclude });
}

export async function assignDriver(id: string, input: AssignInput, actor: AuthUser) {
  await prisma.$transaction(async (tx) => {
    const bill = await lockBill(tx, id);
    let driverName: string;
    if (input.driverId) {
      const driver = await tx.user.findUnique({ where: { id: input.driverId } });
      if (!driver || driver.role !== 'DRIVER' || !driver.isActive) {
        throw badRequest('INVALID_DRIVER', 'Choose an active driver');
      }
      driverName = driver.name;
    } else {
      driverName = input.hiredDriver!.name;
    }
    checkAllowed('assign', bill, actor);
    // The trip vehicle is only stored when it differs from BUSY's, so BUSY corrections still show.
    const tripVehicleNo = input.vehicleNo && input.vehicleNo !== bill.vehicleNo ? input.vehicleNo : null;
    const vehicleHired = input.vehicleHired ?? false;
    const hiredName = input.hiredDriver?.name ?? null;
    const hiredPhone = input.hiredDriver?.phone ?? null;
    const same =
      bill.status === 'ASSIGNED' &&
      bill.driverId === (input.driverId ?? null) &&
      bill.hiredDriverName === hiredName &&
      bill.hiredDriverPhone === hiredPhone &&
      bill.tripVehicleNo === tripVehicleNo &&
      bill.vehicleHired === vehicleHired;
    if (same) return; // nothing to change
    const now = new Date();
    const reassign = bill.driverId !== null || bill.hiredDriverName !== null;
    await tx.bill.update({
      where: { id },
      data: {
        status: 'ASSIGNED',
        driverId: input.driverId ?? null,
        hiredDriverName: hiredName,
        hiredDriverPhone: hiredPhone,
        tripVehicleNo,
        vehicleHired,
        assignedById: actor.id,
        assignedAt: now,
        loadedAt: null,
        // A new assignment cancels any delivery link sent earlier.
        deliveryLinkHash: null,
        deliveryLinkExpiresAt: null,
      },
    });
    await addEvent(tx, id, actor.id, reassign ? 'REASSIGNED' : 'ASSIGNED', {
      fromDriverId: bill.driverId,
      fromHiredDriverName: bill.hiredDriverName,
      toDriverId: input.driverId ?? null,
      toDriverName: driverName,
      hiredDriver: !input.driverId,
      vehicleNo: tripVehicleNo ?? bill.vehicleNo,
      vehicleHired,
    });
  });
  return reload(id);
}

/** Driver steps. Repeating a step that already happened returns the bill (weak-network retries). */
async function driverStep(id: string, actor: AuthUser, action: 'loaded' | 'left') {
  const target: BillStatus = action === 'loaded' ? 'LOADED' : 'LEFT';
  let changed = false;
  await prisma.$transaction(async (tx) => {
    const bill = await lockBill(tx, id);
    if (
      actor.role === 'DRIVER' &&
      bill.driverId === actor.id &&
      bill.status !== 'CANCELLED' &&
      STATUS_ORDER[bill.status] >= STATUS_ORDER[target]
    ) {
      return;
    }
    checkAllowed(action, bill, actor);
    const now = new Date();
    await tx.bill.update({
      where: { id },
      data: action === 'loaded' ? { status: 'LOADED', loadedAt: now } : { status: 'LEFT', leftAt: now },
    });
    await addEvent(tx, id, actor.id, target);
    changed = true;
  });
  if (changed && action === 'left') void notifyBill('bill.left', id);
  return reload(id);
}

export const markLoaded = (id: string, actor: AuthUser) => driverStep(id, actor, 'loaded');
export const markLeft = (id: string, actor: AuthUser) => driverStep(id, actor, 'left');

/**
 * Proof files are already saved on disk by the caller. Returns `created: false` when the bill
 * was already delivered by this driver (retry), so the caller can delete the duplicate files.
 */
export async function deliverWithProof(
  id: string,
  actor: AuthUser,
  proof: { photoPath: string; signaturePath: string; receivedByName?: string | null },
) {
  let created = false;
  await prisma.$transaction(async (tx) => {
    const bill = await lockBill(tx, id);
    if (actor.role === 'DRIVER' && bill.driverId === actor.id && bill.status === 'DELIVERED') return;
    checkAllowed('deliver', bill, actor);
    const now = new Date();
    await tx.billProof.create({
      data: {
        billId: id,
        photoPath: proof.photoPath,
        signaturePath: proof.signaturePath,
        receivedByName: proof.receivedByName || null,
        uploadedById: actor.id,
      },
    });
    await tx.bill.update({ where: { id }, data: { status: 'DELIVERED', deliveredAt: now } });
    await addEvent(tx, id, actor.id, 'DELIVERED', {
      proof: 'photo+signature',
      ...(actor.role !== 'DRIVER' ? { forHiredDriver: bill.hiredDriverName } : {}),
    });
    created = true;
  });
  if (created) void notifyBill('bill.delivered', id);
  return { bill: await reload(id), created };
}

export async function cancelBill(id: string, reason: string, actor: AuthUser) {
  await prisma.$transaction(async (tx) => {
    const bill = await lockBill(tx, id);
    checkAllowed('cancel', bill, actor);
    if (actor.role === 'CASHIER' && !cashierMayCancel(bill.status)) {
      throw forbidden('Only Admin can cancel a bill after it is loaded');
    }
    await tx.bill.update({
      where: { id },
      data: {
        status: 'CANCELLED',
        cancelledAt: new Date(),
        cancelReason: reason,
        cancelledById: actor.id,
        deliveryLinkHash: null,
        deliveryLinkExpiresAt: null,
      },
    });
    await addEvent(tx, id, actor.id, 'CANCELLED', { reason, fromStatus: bill.status });
  });
  return reload(id);
}

export async function closeWithoutProof(id: string, reason: string, actor: AuthUser) {
  await prisma.$transaction(async (tx) => {
    const bill = await lockBill(tx, id);
    checkAllowed('closeWithoutProof', bill, actor);
    await tx.bill.update({
      where: { id },
      data: {
        status: 'DELIVERED',
        deliveredAt: new Date(),
        closedWithoutProofReason: reason,
        deliveryLinkHash: null,
        deliveryLinkExpiresAt: null,
      },
    });
    await addEvent(tx, id, actor.id, 'CLOSED_WITHOUT_PROOF', { reason, fromStatus: bill.status });
  });
  void notifyBill('bill.delivered', id);
  return reload(id);
}
