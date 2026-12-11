import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { config } from '../config';
import { prisma } from '../lib/db';
import { forbidden, unauthorized } from '../lib/errors';

export interface AuthUser {
  id: string;
  empId: string;
  name: string;
  role: Role;
  mustChangePassword: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function signAccessToken(userId: string): string {
  return jwt.sign({ sub: userId }, config().JWT_ACCESS_SECRET, {
    expiresIn: config().ACCESS_TOKEN_TTL_SEC,
    algorithm: 'HS256',
  });
}

/**
 * Checks the Bearer token and loads the user. The user row is read on every request so a
 * deactivated account stops working at once, not only when its token expires.
 * Users who still have to change their temporary password may only use /auth routes.
 */
export function requireAuth(opts: { allowPendingPasswordChange?: boolean } = {}) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7) : null;
      if (!token) throw unauthorized();
      let sub: string;
      try {
        const payload = jwt.verify(token, config().JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
        sub = String((payload as jwt.JwtPayload).sub);
      } catch {
        throw unauthorized('TOKEN_INVALID', 'Session expired, please log in again');
      }
      const user = await prisma.user.findUnique({ where: { id: sub } });
      if (!user || !user.isActive) throw unauthorized('ACCOUNT_INACTIVE', 'Account is not active');
      if (user.mustChangePassword && !opts.allowPendingPasswordChange) {
        throw forbidden('Please change your temporary password first');
      }
      req.user = {
        id: user.id,
        empId: user.empId,
        name: user.name,
        role: user.role,
        mustChangePassword: user.mustChangePassword,
      };
      next();
    } catch (e) {
      next(e);
    }
  };
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) return next(forbidden());
    next();
  };
}
