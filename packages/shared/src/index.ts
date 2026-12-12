import { z } from 'zod';

export const ROLES = ['ADMIN', 'CASHIER', 'DRIVER'] as const;
export type Role = (typeof ROLES)[number];

export const BILL_STATUSES = [
  'CREATED',
  'ASSIGNED',
  'LOADED',
  'LEFT',
  'DELIVERED',
  'CANCELLED',
] as const;
export type BillStatus = (typeof BILL_STATUSES)[number];

/** 10-digit Indian mobile, with or without +91 / 0 prefix and spaces. */
export function normalizeIndianMobile(input: string | null | undefined): string | null {
  if (!input) return null;
  const digits = input.replace(/\D/g, '');
  let ten = digits;
  if (digits.length === 12 && digits.startsWith('91')) ten = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith('0')) ten = digits.slice(1);
  if (!/^[6-9]\d{9}$/.test(ten)) return null;
  return `+91${ten}`;
}

// ---------- Auth ----------
export const loginSchema = z.object({
  empId: z.string().trim().min(1).max(20),
  password: z.string().min(1).max(200),
});

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  .max(200)
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a number');

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});

export const refreshSchema = z.object({ refreshToken: z.string().min(10) });

// ---------- Users ----------
export const empIdSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{3,20}$/, 'Emp ID: 3-20 letters/numbers');

export const createUserSchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().max(20).optional().nullable(),
  role: z.enum(['CASHIER', 'DRIVER', 'ADMIN']),
  empId: empIdSchema,
  tempPassword: passwordSchema,
});

export const updateUserSchema = z
  .object({
    name: z.string().trim().min(1).max(100).optional(),
    phone: z.string().trim().max(20).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .strict();

export const resetPasswordSchema = z.object({ tempPassword: passwordSchema });

// ---------- Bills ----------
/** Vehicle no. as typed: upper-case, spaces and dashes removed (BR 01 GF-7839 → BR01GF7839). */
export const vehicleNoSchema = z
  .string()
  .trim()
  .transform((s) => s.toUpperCase().replace(/[\s-]/g, ''))
  .pipe(z.string().min(4, 'Enter the vehicle number').max(30));

/**
 * Assign a bill to one of our drivers (driverId) or to a hired / outside driver who has no
 * account (hiredDriver). The vehicle is chosen per trip; when left out, BUSY's Vehicle No. is used.
 */
export const assignSchema = z
  .object({
    driverId: z.string().uuid().optional(),
    hiredDriver: z
      .object({
        name: z.string().trim().min(2, "Enter the driver's name").max(100),
        phone: z
          .string()
          .trim()
          .refine((p) => normalizeIndianMobile(p) !== null, 'Enter a 10-digit mobile number')
          .transform((p) => normalizeIndianMobile(p)!),
      })
      .optional(),
    vehicleNo: vehicleNoSchema.optional(),
    vehicleHired: z.boolean().optional(),
  })
  .refine((v) => (v.driverId ? 1 : 0) + (v.hiredDriver ? 1 : 0) === 1, {
    message: 'Choose one of our drivers or enter a hired driver',
    path: ['driverId'],
  });
export type AssignInput = z.infer<typeof assignSchema>;
export const cancelSchema = z.object({ reason: z.string().trim().min(3).max(500) });
export const closeWithoutProofSchema = z.object({ reason: z.string().trim().min(3).max(500) });

export const listBillsQuerySchema = z.object({
  status: z.enum(BILL_STATUSES).optional(),
  active: z.enum(['true', 'false']).optional(),
  from: z.string().datetime({ offset: true }).optional(),
  to: z.string().datetime({ offset: true }).optional(),
  driverId: z.string().uuid().optional(),
  branch: z.string().max(20).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

// ---------- BUSY import (sync agent -> API) ----------
export const importItemSchema = z.object({
  name: z.string().trim().min(1).max(200),
  qty: z.number().finite(),
  unit: z.string().trim().max(20).optional().nullable(),
  godown: z.string().trim().max(50).optional().nullable(),
});

export const importBillSchema = z.object({
  /** Shop's invoice number, e.g. PRS/7713/2026-27 */
  billNo: z.string().trim().min(1).max(50),
  /** Invoice series / branch code, e.g. PRS */
  branch: z.string().trim().min(1).max(20),
  /** Date+time of billing in BUSY, ISO 8601 with offset */
  billedAt: z.string().datetime({ offset: true }),
  partyName: z.string().trim().min(1).max(200),
  partyPhone: z.string().trim().max(30).optional().nullable(),
  address: z.string().trim().max(1000).optional().nullable(),
  salesman: z.string().trim().max(100).optional().nullable(),
  /** Bills with an empty vehicle no. are counter sales: the API skips them. */
  vehicleNo: z.string().trim().max(30).optional().nullable(),
  items: z.array(importItemSchema).max(500).default([]),
  grandTotal: z.number().finite().optional().nullable(),
  /** BUSY's own internal id for the voucher, if known */
  sourceRef: z.string().trim().max(100).optional().nullable(),
});
export type ImportBill = z.infer<typeof importBillSchema>;

export const importPayloadSchema = z.object({
  agentVersion: z.string().max(50).optional(),
  bills: z.array(importBillSchema).max(500),
});
export type ImportPayload = z.infer<typeof importPayloadSchema>;
