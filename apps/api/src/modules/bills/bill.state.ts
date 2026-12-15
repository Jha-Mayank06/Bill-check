import { BillStatus, Role } from '@prisma/client';

/**
 * Explicit transition table (PRD §3, with the Dec 2026 changes).
 * Bills start as CREATED when the BUSY import brings them in.
 */
export type BillAction = 'assign' | 'loaded' | 'left' | 'deliver' | 'cancel' | 'closeWithoutProof';

interface Rule {
  from: BillStatus[];
  to: BillStatus | 'SAME';
  roles: Role[];
}

export const TRANSITIONS: Record<BillAction, Rule> = {
  // Reassigning from LOADED sends the bill back to ASSIGNED (new driver has to load again).
  assign: { from: ['CREATED', 'ASSIGNED', 'LOADED'], to: 'ASSIGNED', roles: ['ADMIN', 'CASHIER'] },
  // Staff (Admin/Cashier) may do the driver steps only for a hired / outside driver, who has no
  // account (see staffMayDoDriverStep). The hired driver can also use a one-time delivery link.
  loaded: { from: ['ASSIGNED'], to: 'LOADED', roles: ['DRIVER', 'ADMIN', 'CASHIER'] },
  left: { from: ['LOADED'], to: 'LEFT', roles: ['DRIVER', 'ADMIN', 'CASHIER'] },
  deliver: { from: ['LEFT'], to: 'DELIVERED', roles: ['DRIVER', 'ADMIN', 'CASHIER'] },
  cancel: { from: ['CREATED', 'ASSIGNED', 'LOADED', 'LEFT'], to: 'CANCELLED', roles: ['ADMIN', 'CASHIER'] },
  // Admin closes a bill when proof can't be taken (e.g. driver's phone died), with a reason.
  closeWithoutProof: { from: ['ASSIGNED', 'LOADED', 'LEFT'], to: 'DELIVERED', roles: ['ADMIN'] },
};

/** A bill handed to a hired / outside driver (no account). */
export function isHiredDriverBill(b: { driverId: string | null; hiredDriverName: string | null }) {
  return b.driverId === null && b.hiredDriverName !== null;
}

/** Extra limits on top of the table. */
export function cashierMayCancel(status: BillStatus) {
  return status === 'CREATED' || status === 'ASSIGNED';
}

export const FINAL_STATUSES: BillStatus[] = ['DELIVERED', 'CANCELLED'];

/** Order used to decide if a driver's repeat tap (weak network retry) already happened. */
export const STATUS_ORDER: Record<BillStatus, number> = {
  CREATED: 0,
  ASSIGNED: 1,
  LOADED: 2,
  LEFT: 3,
  DELIVERED: 4,
  CANCELLED: 99,
};
