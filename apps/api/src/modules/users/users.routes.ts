import { Router } from 'express';
import { Prisma, Role } from '@prisma/client';
import { z } from 'zod';
import {
  createUserSchema,
  normalizeIndianMobile,
  resetPasswordSchema,
  updateUserSchema,
} from '@bill-check/shared';
import { ah } from '../../middleware/asyncHandler';
import { requireAuth, requireRole } from '../../middleware/auth';
import { prisma } from '../../lib/db';
import { badRequest, conflict, notFound } from '../../lib/errors';
import { parse } from '../../lib/validate';
import { hashPassword, publicUser, revokeAllRefreshTokens } from '../auth/auth.service';

export const usersRouter = Router();
export const driversRouter = Router();

function phoneOrNull(p: string | null | undefined) {
  if (!p) return null;
  const n = normalizeIndianMobile(p);
  if (!n) throw badRequest('INVALID_PHONE', 'Enter a valid 10-digit mobile number');
  return n;
}

usersRouter.use(requireAuth(), requireRole('ADMIN'));

const listQuery = z.object({
  role: z.enum(['ADMIN', 'CASHIER', 'DRIVER']).optional(),
  active: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(100).optional(),
});

usersRouter.get(
  '/',
  ah(async (req, res) => {
    const { role, active, q } = parse(listQuery, req.query);
    const where: Prisma.UserWhereInput = {
      role: role as Role | undefined,
      isActive: active === undefined ? undefined : active === 'true',
      OR: q
        ? [
            { name: { contains: q, mode: 'insensitive' } },
            { empId: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q } },
          ]
        : undefined,
    };
    const users = await prisma.user.findMany({ where, orderBy: [{ role: 'asc' }, { empId: 'asc' }] });
    res.json({ data: users.map(publicUser) });
  }),
);

usersRouter.post(
  '/',
  ah(async (req, res) => {
    const body = parse(createUserSchema, req.body);
    const exists = await prisma.user.findUnique({ where: { empId: body.empId } });
    if (exists) throw conflict('EMP_ID_TAKEN', 'This Emp ID is already used');
    const user = await prisma.user.create({
      data: {
        empId: body.empId,
        name: body.name,
        phone: phoneOrNull(body.phone),
        role: body.role,
        passwordHash: await hashPassword(body.tempPassword),
        mustChangePassword: true,
        createdById: req.user!.id,
      },
    });
    res.status(201).json({ user: publicUser(user) });
  }),
);

usersRouter.get(
  '/:id',
  ah(async (req, res) => {
    const user = await prisma.user.findUnique({ where: { id: parse(z.string().uuid(), req.params.id) } });
    if (!user) throw notFound('User not found');
    res.json({ user: publicUser(user) });
  }),
);

usersRouter.patch(
  '/:id',
  ah(async (req, res) => {
    const id = parse(z.string().uuid(), req.params.id);
    const body = parse(updateUserSchema, req.body);
    if (id === req.user!.id && body.isActive === false) {
      throw badRequest('SELF_DEACTIVATE', 'You cannot deactivate your own account');
    }
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) throw notFound('User not found');
    const user = await prisma.user.update({
      where: { id },
      data: {
        name: body.name,
        phone: body.phone === undefined ? undefined : phoneOrNull(body.phone),
        isActive: body.isActive,
      },
    });
    if (body.isActive === false) await revokeAllRefreshTokens(id);
    res.json({ user: publicUser(user) });
  }),
);

usersRouter.post(
  '/:id/reset-password',
  ah(async (req, res) => {
    const id = parse(z.string().uuid(), req.params.id);
    const { tempPassword } = parse(resetPasswordSchema, req.body);
    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) throw notFound('User not found');
    const user = await prisma.user.update({
      where: { id },
      data: {
        passwordHash: await hashPassword(tempPassword),
        mustChangePassword: true,
        failedLoginCount: 0,
        lockedUntil: null,
      },
    });
    await revokeAllRefreshTokens(id);
    res.json({ user: publicUser(user) });
  }),
);

// Picker list of active drivers, for Admin and Cashier.
driversRouter.get(
  '/',
  requireAuth(),
  requireRole('ADMIN', 'CASHIER'),
  ah(async (_req, res) => {
    const drivers = await prisma.user.findMany({
      where: { role: 'DRIVER', isActive: true },
      orderBy: { name: 'asc' },
      select: { id: true, empId: true, name: true, phone: true },
    });
    res.json({ data: drivers });
  }),
);
