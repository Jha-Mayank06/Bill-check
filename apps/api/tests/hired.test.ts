import request from 'supertest';
import { User } from '@prisma/client';
import { redactLinkTokens } from '../src/app';
import { prisma } from '../src/lib/db';
import { app, auth, createUser, fakeBill, importBills, JPEG, PNG, resetDb, tokenFor } from './helpers';

let adminT: string, cashT: string, drv1T: string;
let drv1: User;

beforeEach(async () => {
  await resetDb();
  await createUser('ADM001', 'ADMIN');
  await createUser('CSH001', 'CASHIER');
  drv1 = await createUser('DRV001', 'DRIVER');
  [adminT, cashT, drv1T] = await Promise.all(['ADM001', 'CSH001', 'DRV001'].map(tokenFor));
});
afterAll(() => prisma.$disconnect());

async function newBill(overrides = {}) {
  const b = fakeBill(overrides);
  await importBills([b]);
  return prisma.bill.findUniqueOrThrow({ where: { billNo: b.billNo } });
}
const post = (url: string, t: string, body?: object) => request(app).post(url).set(auth(t)).send(body);
const HIRED = { hiredDriver: { name: 'Sonu (Raju Transport)', phone: '97711 22334' }, vehicleNo: 'br 06 ga-1234', vehicleHired: true };

describe('vehicle per trip', () => {
  it('uses BUSY vehicle unless another is chosen at assign', async () => {
    const bill = await newBill();
    let r = await post(`/api/v1/bills/${bill.id}/assign`, cashT, { driverId: drv1.id });
    expect(r.body.bill).toMatchObject({ vehicleNo: 'BR01GF7839', busyVehicleNo: 'BR01GF7839', vehicleHired: false });
    r = await post(`/api/v1/bills/${bill.id}/assign`, cashT, { driverId: drv1.id, vehicleNo: 'BR 01 AB-9999', vehicleHired: true });
    expect(r.status).toBe(200);
    expect(r.body.bill).toMatchObject({ vehicleNo: 'BR01AB9999', busyVehicleNo: 'BR01GF7839', vehicleHired: true });
    const ev = await request(app).get(`/api/v1/bills/${bill.id}/events`).set(auth(adminT));
    expect(ev.body.data.at(-1)).toMatchObject({ event: 'REASSIGNED', meta: { vehicleNo: 'BR01AB9999', vehicleHired: true } });
    // Search finds the trip vehicle too.
    const s = await request(app).get('/api/v1/bills?q=AB9999').set(auth(cashT));
    expect(s.body.total).toBe(1);
  });
});

describe('hired / outside driver', () => {
  it('validates the assign body', async () => {
    const bill = await newBill();
    expect((await post(`/api/v1/bills/${bill.id}/assign`, cashT, { ...HIRED, driverId: drv1.id })).status).toBe(400);
    expect((await post(`/api/v1/bills/${bill.id}/assign`, cashT, {})).status).toBe(400);
    expect((await post(`/api/v1/bills/${bill.id}/assign`, cashT, { hiredDriver: { name: 'Sonu', phone: '123' } })).status).toBe(400);
  });

  it('staff do the steps and the proof for a hired driver; not for our own drivers', async () => {
    const bill = await newBill();
    const a = await post(`/api/v1/bills/${bill.id}/assign`, cashT, HIRED);
    expect(a.status).toBe(200);
    expect(a.body.bill).toMatchObject({
      status: 'ASSIGNED', driver: null, hiredDriver: { name: 'Sonu (Raju Transport)', phone: '+919771122334' },
      vehicleNo: 'BR06GA1234', vehicleHired: true,
    });
    // Our drivers don't see it.
    expect((await request(app).get(`/api/v1/bills/${bill.id}`).set(auth(drv1T))).status).toBe(404);
    expect((await post(`/api/v1/bills/${bill.id}/loaded`, drv1T)).status).toBe(404);

    expect((await post(`/api/v1/bills/${bill.id}/loaded`, cashT)).body.bill.status).toBe('LOADED');
    expect((await post(`/api/v1/bills/${bill.id}/left`, cashT)).body.bill.status).toBe('LEFT');
    const d = await request(app).post(`/api/v1/bills/${bill.id}/deliver`).set(auth(cashT))
      .attach('photo', JPEG, 'p.jpg').attach('signature', PNG, 's.png');
    expect(d.status).toBe(200);
    expect(d.body.bill.status).toBe('DELIVERED');

    const own = await newBill();
    await post(`/api/v1/bills/${own.id}/assign`, cashT, { driverId: drv1.id });
    expect((await post(`/api/v1/bills/${own.id}/loaded`, cashT)).status).toBe(403);
  });
});

describe('delivery link', () => {
  async function hiredBill() {
    const bill = await newBill();
    await post(`/api/v1/bills/${bill.id}/assign`, cashT, HIRED);
    const r = await post(`/api/v1/bills/${bill.id}/delivery-link`, cashT);
    expect(r.status).toBe(200);
    const token = (r.body.url as string).split('/d/')[1];
    return { bill, token, res: r };
  }
  const pub = (token: string, path = '') => `/api/v1/public/delivery/${token}${path}`;

  it('only for hired drivers and only for staff', async () => {
    const bill = await newBill();
    await post(`/api/v1/bills/${bill.id}/assign`, cashT, { driverId: drv1.id });
    expect((await post(`/api/v1/bills/${bill.id}/delivery-link`, cashT)).status).toBe(400);
    expect((await post(`/api/v1/bills/${bill.id}/delivery-link`, drv1T)).status).toBe(403);
    expect((await request(app).post(`/api/v1/bills/${bill.id}/delivery-link`)).status).toBe(401);
  });

  it('hired driver leaves and delivers with proof through the link', async () => {
    const { bill, token, res } = await hiredBill();
    expect(res.body.url).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/d\/[A-Za-z0-9_-]{32}$/);
    expect(res.body.bill.deliveryLinkActive).toBe(true);

    const page = await request(app).get(`/d/${token}`);
    expect(page.status).toBe(200);
    expect(page.text).toContain('/d/page.js');
    expect((await request(app).get('/d/page.js')).status).toBe(200);

    const v = await request(app).get(pub(token));
    expect(v.status).toBe(200);
    expect(v.body.bill).toMatchObject({ billNo: bill.billNo, status: 'ASSIGNED', vehicleNo: 'BR06GA1234' });
    expect(v.body.bill.grandTotal).toBeUndefined();

    // Delivering before leaving is refused.
    const early = await request(app).post(pub(token, '/deliver')).attach('photo', JPEG, 'p.jpg').attach('signature', PNG, 's.png');
    expect(early.status).toBe(409);

    expect((await request(app).post(pub(token, '/left'))).body.bill.status).toBe('LEFT');
    expect((await request(app).post(pub(token, '/left'))).status).toBe(200); // repeat is fine

    const d = await request(app).post(pub(token, '/deliver')).field('receivedByName', 'Mr. Kumar')
      .attach('photo', JPEG, 'p.jpg').attach('signature', PNG, 's.png');
    expect(d.status).toBe(200);
    expect(d.body.bill.status).toBe('DELIVERED');
    const again = await request(app).post(pub(token, '/deliver')).attach('photo', JPEG, 'p.jpg').attach('signature', PNG, 's.png');
    expect(again.status).toBe(200);
    expect(await prisma.billProof.count({ where: { billId: bill.id } })).toBe(1);

    const full = await request(app).get(`/api/v1/bills/${bill.id}`).set(auth(adminT));
    expect(full.body.bill.proof.receivedByName).toBe('Mr. Kumar');
    const ev = await request(app).get(`/api/v1/bills/${bill.id}/events`).set(auth(adminT));
    expect(ev.body.data.map((e: { event: string }) => e.event)).toEqual(['CREATED', 'ASSIGNED', 'LINK_SENT', 'LOADED', 'LEFT', 'DELIVERED']);
    expect(ev.body.data.at(-1).meta).toMatchObject({ via: 'link', by: 'Sonu (Raju Transport)' });
  });

  it('a new assignment, cancel or expiry ends the link; bad tokens are refused', async () => {
    const { bill, token } = await hiredBill();
    await post(`/api/v1/bills/${bill.id}/assign`, cashT, { driverId: drv1.id });
    expect((await request(app).get(pub(token))).status).toBe(404);

    const b2 = await hiredBill();
    await post(`/api/v1/bills/${b2.bill.id}/cancel`, cashT, { reason: 'customer cancelled' });
    expect((await request(app).get(pub(b2.token))).status).toBe(404);

    const b3 = await hiredBill();
    await prisma.bill.update({ where: { id: b3.bill.id }, data: { deliveryLinkExpiresAt: new Date(Date.now() - 1000) } });
    expect((await request(app).post(pub(b3.token, '/left'))).status).toBe(404);

    expect((await request(app).get(pub('short'))).status).toBe(400);
    expect((await request(app).get(pub('A'.repeat(32)))).status).toBe(404);
  });

  it('keeps tokens out of logged addresses', () => {
    expect(redactLinkTokens('/d/abcdefghijklmnopqrstuvwxyz012345')).toBe('/d/[token]');
    expect(redactLinkTokens('/api/v1/public/delivery/abcdefghijklmnopqrstuvwxyz012345/left')).toBe('/api/v1/public/delivery/[token]/left');
    expect(redactLinkTokens('/api/v1/bills')).toBe('/api/v1/bills');
  });
});
