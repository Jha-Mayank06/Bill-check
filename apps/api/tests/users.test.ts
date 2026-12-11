import request from 'supertest';
import { prisma } from '../src/lib/db';
import { app, auth, createUser, PASSWORD, resetDb, tokenFor } from './helpers';

let admin: string;
beforeEach(async () => {
  await resetDb();
  await createUser('ADM001', 'ADMIN');
  admin = await tokenFor('ADM001');
});
afterAll(() => prisma.$disconnect());

describe('users (admin only)', () => {
  it('admin creates staff who must change the temp password', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set(auth(admin))
      .send({ name: 'Suresh', phone: '9876543210', role: 'DRIVER', empId: 'drv010', tempPassword: 'Temp1234' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ empId: 'DRV010', phone: '+919876543210', mustChangePassword: true });
    const dup = await request(app)
      .post('/api/v1/users')
      .set(auth(admin))
      .send({ name: 'X', role: 'DRIVER', empId: 'DRV010', tempPassword: 'Temp1234' });
    expect(dup.status).toBe(409);
  });

  it('cashier and driver cannot manage users', async () => {
    await createUser('CSH001', 'CASHIER');
    await createUser('DRV001', 'DRIVER');
    for (const emp of ['CSH001', 'DRV001']) {
      const t = await tokenFor(emp);
      expect((await request(app).get('/api/v1/users').set(auth(t))).status).toBe(403);
      expect(
        (await request(app).post('/api/v1/users').set(auth(t)).send({ name: 'x', role: 'DRIVER', empId: 'DRV099', tempPassword: 'Temp1234' })).status,
      ).toBe(403);
    }
  });

  it('deactivated users cannot log in and their sessions stop working', async () => {
    const drv = await createUser('DRV001', 'DRIVER');
    const login = await request(app).post('/api/v1/auth/login').send({ empId: 'DRV001', password: PASSWORD });
    const res = await request(app).patch(`/api/v1/users/${drv.id}`).set(auth(admin)).send({ isActive: false });
    expect(res.status).toBe(200);
    expect((await request(app).post('/api/v1/auth/login').send({ empId: 'DRV001', password: PASSWORD })).status).toBe(401);
    expect((await request(app).get('/api/v1/bills').set(auth(login.body.accessToken))).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/refresh').send({ refreshToken: login.body.refreshToken })).status).toBe(401);
  });

  it('reset password forces a change and unlocks', async () => {
    const drv = await createUser('DRV001', 'DRIVER');
    await prisma.user.update({ where: { id: drv.id }, data: { lockedUntil: new Date(Date.now() + 600_000) } });
    const res = await request(app).post(`/api/v1/users/${drv.id}/reset-password`).set(auth(admin)).send({ tempPassword: 'Reset1234' });
    expect(res.status).toBe(200);
    const login = await request(app).post('/api/v1/auth/login').send({ empId: 'DRV001', password: 'Reset1234' });
    expect(login.status).toBe(200);
    expect(login.body.user.mustChangePassword).toBe(true);
  });

  it('cashier can list active drivers only', async () => {
    await createUser('CSH001', 'CASHIER');
    await createUser('DRV001', 'DRIVER');
    await createUser('DRV002', 'DRIVER', { active: false });
    const t = await tokenFor('CSH001');
    const res = await request(app).get('/api/v1/drivers').set(auth(t));
    expect(res.status).toBe(200);
    expect(res.body.data.map((d: { empId: string }) => d.empId)).toEqual(['DRV001']);
    const drv = await tokenFor('DRV001');
    expect((await request(app).get('/api/v1/drivers').set(auth(drv))).status).toBe(403);
  });
});
