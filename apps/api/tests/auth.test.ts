import request from 'supertest';
import { prisma } from '../src/lib/db';
import { app, auth, createUser, PASSWORD, resetDb } from './helpers';

beforeEach(resetDb);
afterAll(() => prisma.$disconnect());

const login = (empId: string, password = PASSWORD) =>
  request(app).post('/api/v1/auth/login').send({ empId, password });

describe('auth', () => {
  it('logs in with Emp ID in any case and returns tokens', async () => {
    await createUser('CSH001', 'CASHIER');
    const res = await login('csh001');
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
    expect(res.body.user.role).toBe('CASHIER');
    expect(res.body.user.passwordHash).toBeUndefined();
  });

  it('gives the same message for unknown user and wrong password', async () => {
    await createUser('CSH001', 'CASHIER');
    const a = await login('CSH001', 'wrong');
    const b = await login('NOPE01', 'wrong');
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error.message).toBe(b.body.error.message);
  });

  it('locks the account for 15 minutes after 5 wrong passwords', async () => {
    await createUser('DRV001', 'DRIVER');
    for (let i = 0; i < 4; i++) expect((await login('DRV001', 'bad')).status).toBe(401);
    expect((await login('DRV001', 'bad')).status).toBe(423);
    expect((await login('DRV001')).status).toBe(423); // even the right password
    const u = await prisma.user.findUniqueOrThrow({ where: { empId: 'DRV001' } });
    expect(u.lockedUntil!.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);
  });

  it('rotates refresh tokens and refuses reuse of the old one', async () => {
    await createUser('CSH001', 'CASHIER');
    const first = (await login('CSH001')).body.refreshToken;
    const r1 = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: first });
    expect(r1.status).toBe(200);
    expect(r1.body.refreshToken).not.toBe(first);
    const reuse = await request(app).post('/api/v1/auth/refresh').send({ refreshToken: first });
    expect(reuse.status).toBe(401);
  });

  it('logout revokes the refresh token', async () => {
    await createUser('CSH001', 'CASHIER');
    const { refreshToken } = (await login('CSH001')).body;
    expect((await request(app).post('/api/v1/auth/logout').send({ refreshToken })).status).toBe(204);
    expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken })).status).toBe(401);
  });

  it('forces a password change before anything else', async () => {
    await createUser('DRV009', 'DRIVER', { mustChange: true });
    const { accessToken } = (await login('DRV009')).body;
    expect((await request(app).get('/api/v1/bills').set(auth(accessToken))).status).toBe(403);
    expect((await request(app).get('/api/v1/auth/me').set(auth(accessToken))).status).toBe(200);
    const weak = await request(app)
      .post('/api/v1/auth/change-password')
      .set(auth(accessToken))
      .send({ currentPassword: PASSWORD, newPassword: 'short' });
    expect(weak.status).toBe(400);
    const ok = await request(app)
      .post('/api/v1/auth/change-password')
      .set(auth(accessToken))
      .send({ currentPassword: PASSWORD, newPassword: 'NewPass123' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.mustChangePassword).toBe(false);
    expect((await request(app).get('/api/v1/bills').set(auth(accessToken))).status).toBe(200);
    expect((await login('DRV009', 'NewPass123')).status).toBe(200);
  });

  it('rejects missing or bad tokens', async () => {
    expect((await request(app).get('/api/v1/bills')).status).toBe(401);
    expect((await request(app).get('/api/v1/bills').set(auth('nope'))).status).toBe(401);
  });

  it('health check works without login', async () => {
    const res = await request(app).get('/health');
    expect(res.body).toEqual({ status: 'ok', db: 'ok' });
  });
});
