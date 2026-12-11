/**
 * Seed script.
 *  - Always: creates the first Admin from SEED_ADMIN_* env vars if no admin exists.
 *    The admin must change this password on first login.
 *  - With SEED_DEMO=true (never in production): adds demo cashiers, drivers and imported bills.
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  const empId = (process.env.SEED_ADMIN_EMP_ID || 'ADM001').toUpperCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  const adminCount = await prisma.user.count({ where: { role: 'ADMIN' } });
  if (adminCount === 0) {
    if (!password || password.length < 8) throw new Error('Set SEED_ADMIN_PASSWORD (8+ chars)');
    await prisma.user.create({
      data: {
        empId,
        name: process.env.SEED_ADMIN_NAME || 'Admin',
        role: 'ADMIN',
        passwordHash: await bcrypt.hash(password, 12),
        mustChangePassword: true,
      },
    });
    console.log(`Created admin ${empId}. Change the password on first login.`);
  } else {
    console.log('Admin already exists, skipping.');
  }

  if (process.env.SEED_DEMO !== 'true') return;
  if (process.env.NODE_ENV === 'production') throw new Error('SEED_DEMO is not allowed in production');

  const pw = await bcrypt.hash('Password@123', 12);
  const people = [
    { empId: 'CSH001', name: 'Counter One', role: 'CASHIER' as const },
    { empId: 'DRV001', name: 'Driver One', role: 'DRIVER' as const },
    { empId: 'DRV002', name: 'Driver Two', role: 'DRIVER' as const },
  ];
  for (const p of people) {
    await prisma.user.upsert({
      where: { empId: p.empId },
      update: {},
      create: { ...p, passwordHash: pw, mustChangePassword: false },
    });
  }
  console.log('Demo users: CSH001, DRV001, DRV002 (password Password@123).');
  console.log('Send demo bills with: npm run demo:import -w @bill-check/api');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
