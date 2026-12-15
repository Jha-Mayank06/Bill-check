import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { changePasswordSchema, loginSchema, refreshSchema } from '@bill-check/shared';
import { ah } from '../../middleware/asyncHandler';
import { requireAuth } from '../../middleware/auth';
import { parse } from '../../lib/validate';
import { prisma } from '../../lib/db';
import * as auth from './auth.service';

export const authRouter = Router();

const loginLimiter = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => process.env.NODE_ENV === 'test',
  message: { error: { code: 'RATE_LIMITED', message: 'Too many tries, wait a minute' } },
});

authRouter.post(
  '/login',
  loginLimiter,
  ah(async (req, res) => {
    const { empId, password } = parse(loginSchema, req.body);
    res.json(await auth.login(empId, password));
  }),
);

authRouter.post(
  '/refresh',
  ah(async (req, res) => {
    const { refreshToken } = parse(refreshSchema, req.body);
    res.json(await auth.refresh(refreshToken));
  }),
);

authRouter.post(
  '/logout',
  ah(async (req, res) => {
    const { refreshToken } = parse(refreshSchema, req.body);
    await auth.logout(refreshToken);
    res.status(204).end();
  }),
);

authRouter.post(
  '/change-password',
  requireAuth({ allowPendingPasswordChange: true }),
  ah(async (req, res) => {
    const { currentPassword, newPassword } = parse(changePasswordSchema, req.body);
    res.json({ user: await auth.changePassword(req.user!.id, currentPassword, newPassword) });
  }),
);

authRouter.get(
  '/me',
  requireAuth({ allowPendingPasswordChange: true }),
  ah(async (req, res) => {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    res.json({ user: auth.publicUser(u) });
  }),
);
