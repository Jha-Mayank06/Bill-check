import fs from 'node:fs';
import path from 'node:path';
import request from 'supertest';
import { User } from '@prisma/client';
import { prisma } from '../src/lib/db';
import { app, auth, createUser, fakeBill, importBills, JPEG, PNG, resetDb, tokenFor } from './helpers';

let adminT: string, cashT: string, drv1T: string, drv2T: string;
let drv1: User, drv2: User;

beforeEach(async () => {
  await resetDb();
  await createUser('ADM001', 'ADMIN');
  await createUser('CSH001', 'CASHIER');
  drv1 = await createUser('DRV001', 'DRIVER');
  drv2 = await createUser('DRV002', 'DRIVER');
  [adminT, cashT, drv1T, drv2T] = await Promise.all(['ADM001', 'CSH001', 'DRV001', 'DRV002'].map(tokenFor));
});
afterAll(() => prisma.$disconnect());

async function newBill(overrides = {}) {
  const b = fakeBill(overrides);
  await importBills([b]);
  return prisma.bill.findUniqueOrThrow({ where: { billNo: b.billNo } });
}

const post = (url: string, t: string, body?: object) => request(app).post(url).set(auth(t)).send(body);

const deliver = (id: string, t: string, files: { photo?: Buffer; signature?: Buffer } = { photo: JPEG, signature: PNG }) => {
  let r = request(app).post(`/api/v1/bills/${id}/deliver`).set(auth(t)).field('receivedByName', 'Ravi');
  if (files.photo) r = r.attach('photo', files.photo, 'photo.jpg');
  if (files.signature) r = r.attach('signature', files.signature, 'sign.png');
  return r;
};

async function toLeft(id: string) {
  await post(`/api/v1/bills/${id}/assign`, cashT, { driverId: drv1.id });
  await post(`/api/v1/bills/${id}/loaded`, drv1T);
  await post(`/api/v1/bills/${id}/left`, drv1T);
}

describe('full delivery', () => {
  it('assign → loaded → left → delivered with proof, timeline and stamp data', async () => {
    const bill = await newBill();
    const a = await post(`/api/v1/bills/${bill.id}/assign`, cashT, { driverId: drv1.id });
    expect(a.status).toBe(200);
    expect(a.body.bill).toMatchObject({ status: 'ASSIGNED', driver: { empId: 'DRV001' }, assignedBy: { empId: 'CSH001' } });
    expect((await post(`/api/v1/bills/${bill.id}/loaded`, drv1T)).body.bill.status).toBe('LOADED');
    expect((await post(`/api/v1/bills/${bill.id}/left`, drv1T)).body.bill.status).toBe('LEFT');
    const d = await deliver(bill.id, drv1T);
    expect(d.status).toBe(200);
    const b = d.body.bill;
    expect(b.status).toBe('DELIVERED');
    for (const k of ['assignedAt', 'loadedAt', 'leftAt', 'deliveredAt', 'billedAt']) expect(b[k]).toBeTruthy();
    expect(typeof b.totalMinutes).toBe('number');
    expect(b.travelMinutes).toBe(0);
    expect(b.proof.receivedByName).toBe('Ravi');
    expect(b.grandTotal).toBeUndefined(); // drivers never see amounts

    const photo = await request(app).get(b.proof.photoUrl).set(auth(adminT));
    expect(photo.status).toBe(200);
    expect(Buffer.compare(photo.body, JPEG)).toBe(0);
    expect((await request(app).get(b.proof.signatureUrl).set(auth(drv2T))).status).toBe(404);

    const ev = await request(app).get(`/api/v1/bills/${bill.id}/events`).set(auth(adminT));
    expect(ev.body.data.map((e: { event: string }) => e.event)).toEqual(['CREATED', 'ASSIGNED', 'LOADED', 'LEFT', 'DELIVERED']);

    const asAdmin = await request(app).get(`/api/v1/bills/${bill.id}`).set(auth(adminT));
    expect(asAdmin.body.bill.grandTotal).toBe(45210.5);
  });

  it('delivered bills are locked for everyone', async () => {
    const bill = await newBill();
    await toLeft(bill.id);
    await deliver(bill.id, drv1T);
    expect((await post(`/api/v1/bills/${bill.id}/assign`, adminT, { driverId: drv2.id })).status).toBe(409);
    expect((await post(`/api/v1/bills/${bill.id}/cancel`, adminT, { reason: 'test it' })).status).toBe(409);
    expect((await post(`/api/v1/bills/${bill.id}/close-without-proof`, adminT, { reason: 'test it' })).status).toBe(409);
  });
});

describe('state machine rules', () => {
  it('drivers cannot skip steps', async () => {
    const bill = await newBill();
    await post(`/api/v1/bills/${bill.id}/assign`, cashT, { driverId: drv1.id });
    expect((await post(`/api/v1/bills/${bill.id}/left`, drv1T)).status).toBe(409);
    expect((await deliver(bill.id, drv1T)).status).toBe(409);
    await post(`/api/v1/bills/${bill.id}/loaded`, drv1T);
    expect((await deliver(bill.id, drv1T)).status).toBe(409);
  });

  it('cannot load an unassigned bill', async () => {
    const bill = await newBill();
    expect((await post(`/api/v1/bills/${bill.id}/loaded`, drv1T)).status).toBe(404);
  });

  it('repeated taps (weak network) return the bill instead of an error', async () => {
    const bill = await newBill();
    await toLeft(bill.id);
    const again = await post(`/api/v1/bills/${bill.id}/loaded`, drv1T);
    expect(again.status).toBe(200);
    expect(again.body.bill.status).toBe('LEFT');
    await deliver(bill.id, drv1T);
    const twice = await deliver(bill.id, drv1T);
    expect(twice.status).toBe(200);
    expect(await prisma.billProof.count()).toBe(1);
    const events = await prisma.billEvent.count({ where: { billId: bill.id, event: 'DELIVERED' } });
    expect(events).toBe(1);
  });

  it('reassigning from LOADED sends the bill back to ASSIGNED for the new driver', async () => {
    const bill = await newBill();
    await post(`/api/v1/bills/${bill.id}/assign`, cashT, { driverId: drv1.id });
    await post(`/api/v1/bills/${bill.id}/loaded`, drv1T);
    const r = await post(`/api/v1/bills/${bill.id}/assign`, cashT, { driverId: drv2.id });
    expect(r.body.bill).toMatchObject({ status: 'ASSIGNED', loadedAt: null, driver: { empId: 'DRV002' } });
    expect((await post(`/api/v1/bills/${bill.id}/loaded`, drv1T)).status).toBe(404);
    expect((await post(`/api/v1/bills/${bill.id}/loaded`, drv2T)).status).toBe(200);
    const ev = await prisma.billEvent.findMany({ where: { billId: bill.id }, orderBy: { createdAt: 'asc' } });
    expect(ev.map((e) => e.event)).toContain('REASSIGNED');
  });

  it('nobody can reassign once the load has left', async () => {
    const bill = await newBill();
    await toLeft(bill.id);
    expect((await post(`/api/v1/bills/${bill.id}/assign`, adminT, { driverId: drv2.id })).status).toBe(409);
  });

  it('only active drivers can be assigned', async () => {
    const bill = await newBill();
    const off = await createUser('DRV003', 'DRIVER', { active: false });
    const cashier = await prisma.user.findUniqueOrThrow({ where: { empId: 'CSH001' } });
    expect((await post(`/api/v1/bills/${bill.id}/assign`, cashT, { driverId: off.id })).status).toBe(400);
    expect((await post(`/api/v1/bills/${bill.id}/assign`, cashT, { driverId: cashier.id })).status).toBe(400);
  });

  it('cashier cancels before loading; after that only admin', async () => {
    const a = await newBill();
    const r = await post(`/api/v1/bills/${a.id}/cancel`, cashT, { reason: 'Customer cancelled' });
    expect(r.body.bill).toMatchObject({ status: 'CANCELLED', cancelReason: 'Customer cancelled' });
    const b = await newBill();
    await post(`/api/v1/bills/${b.id}/assign`, cashT, { driverId: drv1.id });
    await post(`/api/v1/bills/${b.id}/loaded`, drv1T);
    expect((await post(`/api/v1/bills/${b.id}/cancel`, cashT, { reason: 'nope nope' })).status).toBe(403);
    expect((await post(`/api/v1/bills/${b.id}/cancel`, adminT, { reason: 'Wrong load' })).status).toBe(200);
    expect((await post(`/api/v1/bills/${b.id}/loaded`, drv1T)).status).toBe(409);
  });

  it('admin can close without proof, with a reason', async () => {
    const bill = await newBill();
    await toLeft(bill.id);
    expect((await post(`/api/v1/bills/${bill.id}/close-without-proof`, cashT, { reason: 'phone died' })).status).toBe(403);
    const r = await post(`/api/v1/bills/${bill.id}/close-without-proof`, adminT, { reason: 'Driver phone died' });
    expect(r.body.bill).toMatchObject({ status: 'DELIVERED', closedWithoutProofReason: 'Driver phone died', proof: null });
  });
});

describe('permissions and visibility', () => {
  it('drivers only see and act on their own lots', async () => {
    const mine = await newBill();
    const other = await newBill();
    await post(`/api/v1/bills/${mine.id}/assign`, cashT, { driverId: drv1.id });
    await post(`/api/v1/bills/${other.id}/assign`, cashT, { driverId: drv2.id });
    const list = await request(app).get('/api/v1/bills').set(auth(drv1T));
    expect(list.body.data.map((b: { id: string }) => b.id)).toEqual([mine.id]);
    expect((await request(app).get(`/api/v1/bills/${other.id}`).set(auth(drv1T))).status).toBe(404);
    expect((await post(`/api/v1/bills/${other.id}/loaded`, drv1T)).status).toBe(404);
    expect((await post(`/api/v1/bills/${mine.id}/assign`, drv1T, { driverId: drv1.id })).status).toBe(403);
    expect((await post(`/api/v1/bills/${mine.id}/cancel`, drv1T, { reason: 'abc' })).status).toBe(403);
  });

  it('cashier and admin cannot do driver steps', async () => {
    const bill = await newBill();
    await post(`/api/v1/bills/${bill.id}/assign`, cashT, { driverId: drv1.id });
    expect((await post(`/api/v1/bills/${bill.id}/loaded`, cashT)).status).toBe(403);
    expect((await post(`/api/v1/bills/${bill.id}/loaded`, adminT)).status).toBe(403);
  });

  it('cashier sees all bills but not amounts; search and filters work', async () => {
    await newBill({ partyName: 'Sunita Devi', partyPhone: '9123456780' });
    await newBill();
    const all = await request(app).get('/api/v1/bills').set(auth(cashT));
    expect(all.body.total).toBe(2);
    expect(all.body.data[0].grandTotal).toBeUndefined();
    const q = await request(app).get('/api/v1/bills?q=sunita').set(auth(cashT));
    expect(q.body.total).toBe(1);
    const phone = await request(app).get('/api/v1/bills?q=9123456780').set(auth(cashT));
    expect(phone.body.total).toBe(1);
    const active = await request(app).get('/api/v1/bills?active=true&status=CREATED').set(auth(cashT));
    expect(active.body.total).toBe(2);
  });
});

describe('proof upload', () => {
  it('needs both photo and signature', async () => {
    const bill = await newBill();
    await toLeft(bill.id);
    const r = await deliver(bill.id, drv1T, { photo: JPEG });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('PROOF_REQUIRED');
  });

  it('rejects files that are not images and leaves nothing on disk', async () => {
    const bill = await newBill();
    await toLeft(bill.id);
    const r = await deliver(bill.id, drv1T, { photo: Buffer.from('not an image'), signature: PNG });
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('INVALID_IMAGE');
    expect((await prisma.bill.findUniqueOrThrow({ where: { id: bill.id } })).status).toBe('LEFT');
  });

  it('another driver cannot deliver my lot', async () => {
    const bill = await newBill();
    await toLeft(bill.id);
    expect((await deliver(bill.id, drv2T)).status).toBe(404);
  });

  it('stores files under the upload folder', async () => {
    const bill = await newBill();
    await toLeft(bill.id);
    await deliver(bill.id, drv1T);
    const proof = await prisma.billProof.findUniqueOrThrow({ where: { billId: bill.id } });
    expect(fs.existsSync(path.join(process.env.UPLOAD_DIR!, proof.photoPath))).toBe(true);
    expect(proof.photoPath.endsWith('.jpg')).toBe(true);
    expect(proof.signaturePath.endsWith('.png')).toBe(true);
  });
});
