import request from 'supertest';
import { prisma } from '../src/lib/db';
import { app, auth, createUser, fakeBill, importBills, resetDb, tokenFor } from './helpers';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

describe('BUSY import', () => {
  it('rejects calls without the right key', async () => {
    const r1 = await request(app).post('/api/v1/import/bills').send({ bills: [] });
    const r2 = await request(app).post('/api/v1/import/bills').set('X-Import-Key', 'wrong').send({ bills: [] });
    expect(r1.status).toBe(401);
    expect(r2.status).toBe(401);
  });

  it('creates bills with a Unique ID, normalised phone and a CREATED event', async () => {
    const res = await importBills([fakeBill({ billNo: 'PRS/7713/2026-27' })]);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ received: 1, created: 1, updated: 0, skipped: 0 });
    const bill = await prisma.bill.findUniqueOrThrow({ where: { billNo: 'PRS/7713/2026-27' }, include: { events: true } });
    expect(bill.uniqueCode).toMatch(/^BC-\d{6}-0001$/);
    expect(bill.partyPhone).toBe('+919876543210');
    expect(bill.status).toBe('CREATED');
    expect(bill.events).toHaveLength(1);
    expect(bill.events[0]).toMatchObject({ event: 'CREATED', actorId: null });
  });

  it('skips counter sales (no vehicle no.) and other branches', async () => {
    const res = await importBills([
      fakeBill({ vehicleNo: '' }),
      fakeBill({ vehicleNo: null }),
      fakeBill({ branch: 'MZP', billNo: 'MZP/1/2026-27' }),
      fakeBill(),
    ]);
    expect(res.body).toMatchObject({ received: 4, created: 1, skipped: 3 });
    expect(await prisma.bill.count()).toBe(1);
  });

  it('is safe to send the same bill again, and updates it while still editable', async () => {
    const b = fakeBill();
    await importBills([b]);
    const again = await importBills([b]);
    expect(again.body).toMatchObject({ created: 0, updated: 0 });
    const changed = await importBills([{ ...b, partyName: 'Ravi Kumar Singh' }]);
    expect(changed.body).toMatchObject({ updated: 1 });
    const bill = await prisma.bill.findUniqueOrThrow({ where: { billNo: b.billNo }, include: { events: true } });
    expect(bill.partyName).toBe('Ravi Kumar Singh');
    expect(bill.events.map((e) => e.event)).toEqual(['CREATED', 'EDITED']);
    expect(await prisma.bill.count()).toBe(1);
  });

  it('does not change a bill from BUSY once the driver has loaded it', async () => {
    await createUser('CSH001', 'CASHIER');
    const drv = await createUser('DRV001', 'DRIVER');
    const b = fakeBill();
    await importBills([b]);
    const bill = await prisma.bill.findUniqueOrThrow({ where: { billNo: b.billNo } });
    const csh = await tokenFor('CSH001');
    await request(app).post(`/api/v1/bills/${bill.id}/assign`).set(auth(csh)).send({ driverId: drv.id });
    await request(app).post(`/api/v1/bills/${bill.id}/loaded`).set(auth(await tokenFor('DRV001')));
    const res = await importBills([{ ...b, partyName: 'Changed' }]);
    expect(res.body.skipped).toBe(1);
    expect((await prisma.bill.findUniqueOrThrow({ where: { id: bill.id } })).partyName).toBe('Ravi Kumar');
  });

  it('rejects a malformed payload', async () => {
    const res = await importBills([{ billNo: 'X' }]);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('reports the last import time; an empty call counts as a heartbeat', async () => {
    await createUser('ADM001', 'ADMIN');
    const t = await tokenFor('ADM001');
    let s = await request(app).get('/api/v1/import/status').set(auth(t));
    expect(s.body).toMatchObject({ lastImportAt: null, stale: true });
    await importBills([]);
    s = await request(app).get('/api/v1/import/status').set(auth(t));
    expect(s.body.stale).toBe(false);
    expect(s.body.minutesAgo).toBe(0);
  });

  it('drivers cannot see import status', async () => {
    await createUser('DRV001', 'DRIVER');
    const t = await tokenFor('DRV001');
    expect((await request(app).get('/api/v1/import/status').set(auth(t))).status).toBe(403);
  });

  it('gives unique codes when many bills arrive at once', async () => {
    const batches = Array.from({ length: 5 }, () => Array.from({ length: 6 }, () => fakeBill()));
    await Promise.all(batches.map((b) => importBills(b)));
    const codes = (await prisma.bill.findMany({ select: { uniqueCode: true } })).map((b) => b.uniqueCode);
    expect(codes).toHaveLength(30);
    expect(new Set(codes).size).toBe(30);
  });
});
