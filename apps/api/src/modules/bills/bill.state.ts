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
  loaded: { from: ['ASSIGNED'], to: 'LOADED', roles: ['DRIVER'] },
  left: { from: ['LOADED'], to: 'LEFT', roles: ['DRIVER'] },
  deliver: { from: ['LEFT'], to: 'DELIVERED', roles: ['DRIVER'] },
  cancel: { from: ['CREATED', 'ASSIGNED', 'LOADED', 'LEFT'], to: 'CANCELLED', roles: ['ADMIN', 'CASHIER'] },
  // Admin closes a bill when proof can't be taken (e.g. driver's phone died), with a reason.
  closeWithoutProof: { from: ['ASSIGNED', 'LOADED', 'LEFT'], to: 'DELIVERED', roles: ['ADMIN'] },
};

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
