import { HOOK_PORT } from './notify-env';
import crypto from 'node:crypto';
import http from 'node:http';
import request from 'supertest';
import { User } from '@prisma/client';
import { prisma } from '../src/lib/db';
import { app, auth, createUser, fakeBill, importBills, JPEG, PNG, resetDb, tokenFor } from './helpers';

type Hit = { headers: http.IncomingHttpHeaders; body: string };
let hits: Hit[] = [];
let reply = 200;
const server = http.createServer((req, res) => {
  let body = '';
  req.on('data', (c) => (body += c));
  req.on('end', () => {
    hits.push({ headers: req.headers, body });
    res.statusCode = reply;
    res.end('{}');
  });
});
beforeAll(() => new Promise<void>((r) => server.listen(HOOK_PORT, '127.0.0.1', r)));
afterAll(async () => {
  await new Promise((r) => server.close(r));
  await prisma.$disconnect();
});

let cashT: string, drv1T: string;
let drv1: User;
beforeEach(async () => {
  hits = [];
  reply = 200;
  await resetDb();
  await createUser('CSH001', 'CASHIER');
  drv1 = await createUser('DRV001', 'DRIVER');
  [cashT, drv1T] = await Promise.all(['CSH001', 'DRV001'].map(tokenFor));
});

const post = (url: string, t: string, body?: object) => request(app).post(url).set(auth(t)).send(body);
const until = async (n: number) => {
  for (let i = 0; i < 100 && hits.length < n; i++) await new Promise((r) => setTimeout(r, 20));
};

async function deliveredBill() {
  const b = fakeBill();
  await importBills([b]);
  const bill = await prisma.bill.findUniqueOrThrow({ where: { billNo: b.billNo } });
  await post(`/api/v1/bills/${bill.id}/assign`, cashT, { driverId: drv1.id });
  await post(`/api/v1/bills/${bill.id}/loaded`, drv1T);
  await post(`/api/v1/bills/${bill.id}/left`, drv1T);
  await request(app).post(`/api/v1/bills/${bill.id}/deliver`).set(auth(drv1T)).field('receivedByName', 'Ravi')
    .attach('photo', JPEG, 'p.jpg').attach('signature', PNG, 's.png');
  return bill;
}

describe('WhatsApp bot webhook', () => {
  it('sends signed bill.left and bill.delivered with a working photo link, no amounts', async () => {
    const bill = await deliveredBill();
    await until(2);
    expect(hits.map((h) => h.headers['x-billcheck-event'])).toEqual(['bill.left', 'bill.delivered']);
    for (const h of hits) {
      const want = 'sha256=' + crypto.createHmac('sha256', process.env.NOTIFY_SECRET!).update(h.body).digest('hex');
      expect(h.headers['x-billcheck-signature']).toBe(want);
    }
    const d = JSON.parse(hits[1].body);
    expect(d.bill).toMatchObject({ billNo: bill.billNo, partyPhone: '+919876543210', driverName: 'DRIVER DRV001', receivedByName: 'Ravi' });
    expect(JSON.stringify(d)).not.toMatch(/45210|grandTotal/);
    const url = new URL(d.bill.proofPhotoUrl);
    expect(url.origin).toBe('http://public.test');
    expect(url.pathname).toMatch(/\/photo\.jpg$/);
    const photo = await request(app).get(url.pathname + url.search);
    expect(photo.status).toBe(200);
    expect(photo.headers['content-type']).toMatch(/image\/jpeg/);
    // Tampered or expired links don't work.
    const sig = url.searchParams.get('sig')!;
    const bad = url.search.replace(sig, (sig[0] === 'A' ? 'B' : 'A') + sig.slice(1));
    expect((await request(app).get(url.pathname + bad)).status).toBe(404);
    const old = url.search.replace(/exp=\d+/, 'exp=1000');
    expect((await request(app).get(url.pathname + old)).status).toBe(404);
  });

  it('retries a failing bot 3 times on 5xx and never fails the driver', async () => {
    reply = 502;
    const b = fakeBill();
    await importBills([b]);
    const bill = await prisma.bill.findUniqueOrThrow({ where: { billNo: b.billNo } });
    await post(`/api/v1/bills/${bill.id}/assign`, cashT, { driverId: drv1.id });
    await post(`/api/v1/bills/${bill.id}/loaded`, drv1T);
    const r = await post(`/api/v1/bills/${bill.id}/left`, drv1T);
    expect(r.status).toBe(200); // the driver's tap never fails because of the bot
    await until(3);
    await new Promise((res) => setTimeout(res, 100));
    expect(hits).toHaveLength(3);
    // a repeat tap (weak network) sends nothing new
    await post(`/api/v1/bills/${bill.id}/left`, drv1T);
    await new Promise((res) => setTimeout(res, 100));
    expect(hits).toHaveLength(3);
  });
});

describe('bot status lookup', () => {
  it('finds a customer’s recent bills by phone, needs the bot key, hides amounts', async () => {
    const bill = await deliveredBill();
    const key = process.env.BOT_API_KEY!;
    expect((await request(app).get('/api/v1/integrations/bills?phone=9876543210')).status).toBe(401);
    expect((await request(app).get('/api/v1/integrations/bills?phone=9876543210').set('X-Bot-Key', 'wrong')).status).toBe(401);
    expect((await request(app).get('/api/v1/integrations/bills?phone=12').set('X-Bot-Key', key)).status).toBe(400);
    const r = await request(app).get('/api/v1/integrations/bills?phone=+91 98765-43210').set('X-Bot-Key', key);
    expect(r.status).toBe(200);
    expect(r.body.data).toHaveLength(1);
    expect(r.body.data[0]).toMatchObject({ billNo: bill.billNo, status: 'DELIVERED', vehicleNo: 'BR01GF7839' });
    expect(r.body.data[0].grandTotal).toBeUndefined();
    const none = await request(app).get('/api/v1/integrations/bills?phone=9123456789').set('X-Bot-Key', key);
    expect(none.body.data).toEqual([]);
  });
});
