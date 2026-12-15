import bcrypt from 'bcryptjs';
import request from 'supertest';
import { Role } from '@prisma/client';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/db';

export const app = createApp();
export const IMPORT_KEY = process.env.IMPORT_API_KEY!;
export const PASSWORD = 'Password@123';

let pwHash: string | null = null;

export async function resetDb() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE bill_events, bill_proofs, bills, refresh_tokens, daily_counters, import_runs, users CASCADE',
  );
}

export async function createUser(empId: string, role: Role, opts: { mustChange?: boolean; active?: boolean } = {}) {
  pwHash ??= await bcrypt.hash(PASSWORD, 4);
  return prisma.user.create({
    data: {
      empId,
      name: `${role} ${empId}`,
      role,
      passwordHash: pwHash,
      mustChangePassword: opts.mustChange ?? false,
      isActive: opts.active ?? true,
    },
  });
}

export async function tokenFor(empId: string) {
  const res = await request(app).post('/api/v1/auth/login').send({ empId, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed for ${empId}: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.accessToken as string;
}

let seq = 7000;
export function fakeBill(overrides: Record<string, unknown> = {}) {
  seq++;
  return {
    billNo: `PRS/${seq}/2026-27`,
    branch: 'PRS',
    billedAt: '2026-12-11T10:15:00+05:30',
    partyName: 'Ravi Kumar',
    partyPhone: '98765 43210',
    address: 'Main Road, Parsa',
    salesman: 'Amit',
    vehicleNo: 'BR01GF7839',
    items: [{ name: 'Kajaria Tile 600x600', qty: 20, unit: 'BOX', godown: 'PARSA' }],
    grandTotal: 45210.5,
    ...overrides,
  };
}

export async function importBills(bills: unknown[]) {
  return request(app).post('/api/v1/import/bills').set('X-Import-Key', IMPORT_KEY).send({ bills });
}

export const auth = (t: string) => ({ Authorization: `Bearer ${t}` });

// Smallest valid JPEG/PNG headers; the API only checks the magic bytes.
export const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 0xff, 0xd9]);
export const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d]);
