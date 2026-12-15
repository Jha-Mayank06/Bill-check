import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { User } from '@prisma/client';
import { config } from '../../config';
import { prisma } from '../../lib/db';
import { AppError, badRequest, unauthorized } from '../../lib/errors';
import { signAccessToken } from '../../middleware/auth';

export const BCRYPT_COST = 12;
const MAX_FAILED = 5;
const LOCK_MINUTES = 15;

export const hashPassword = (pw: string) => bcrypt.hash(pw, BCRYPT_COST);

const sha256 = (s: string) => crypto.createHash('sha256').update(s).digest('hex');

export function publicUser(u: User) {
  return {
    id: u.id,
    empId: u.empId,
    name: u.name,
    phone: u.phone,
    role: u.role,
    mustChangePassword: u.mustChangePassword,
    isActive: u.isActive,
  };
}

async function issueTokens(user: User) {
  const refreshToken = crypto.randomBytes(64).toString('base64url');
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: sha256(refreshToken),
      expiresAt: new Date(Date.now() + config().REFRESH_TOKEN_TTL_DAYS * 86400_000),
    },
  });
  return { accessToken: signAccessToken(user.id), refreshToken, user: publicUser(user) };
}

let dummy: string | null = null;
const dummyHash = () => (dummy ??= bcrypt.hashSync('not-a-real-password', BCRYPT_COST));

const GENERIC = 'Wrong Emp ID or password';

export async function login(empId: string, password: string) {
  const user = await prisma.user.findUnique({ where: { empId: empId.trim().toUpperCase() } });
  if (!user) {
    await bcrypt.compare(password, dummyHash()); // keep timing similar for unknown Emp IDs
    throw unauthorized('INVALID_CREDENTIALS', GENERIC);
  }
  if (!user.isActive) throw unauthorized('ACCOUNT_INACTIVE', 'This account has been deactivated');
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AppError(423, 'ACCOUNT_LOCKED', 'Too many wrong tries. Try again in 15 minutes.');
  }
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) {
    const failed = user.failedLoginCount + 1;
    const lock = failed >= MAX_FAILED;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: lock ? 0 : failed,
        lockedUntil: lock ? new Date(Date.now() + LOCK_MINUTES * 60_000) : null,
      },
    });
    if (lock) {
      throw new AppError(423, 'ACCOUNT_LOCKED', 'Too many wrong tries. Try again in 15 minutes.');
    }
    throw unauthorized('INVALID_CREDENTIALS', GENERIC);
  }
  const fresh = await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginCount: 0, lockedUntil: null },
  });
  return issueTokens(fresh);
}

export async function refresh(token: string) {
  const row = await prisma.refreshToken.findUnique({
    where: { tokenHash: sha256(token) },
    include: { user: true },
  });
  if (!row || row.revokedAt || row.expiresAt < new Date() || !row.user.isActive) {
    throw unauthorized('REFRESH_INVALID', 'Session expired, please log in again');
  }
  // Rotate: the old token can only be used once.
  const revoked = await prisma.refreshToken.updateMany({
    where: { id: row.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (revoked.count === 0) throw unauthorized('REFRESH_INVALID', 'Session expired');
  return issueTokens(row.user);
}

export async function logout(token: string) {
  await prisma.refreshToken.updateMany({
    where: { tokenHash: sha256(token), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function changePassword(userId: string, current: string, next: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await bcrypt.compare(current, user.passwordHash))) {
    throw badRequest('WRONG_PASSWORD', 'Current password is wrong');
  }
  if (current === next) throw badRequest('SAME_PASSWORD', 'Choose a new password');
  const updated = await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: await hashPassword(next), mustChangePassword: false },
  });
  return publicUser(updated);
}

export async function revokeAllRefreshTokens(userId: string) {
  await prisma.refreshToken.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}
