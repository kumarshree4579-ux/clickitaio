import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../utils/jwt';
import { User, UserRole } from '../models/user';

export interface AuthedRequest extends Request {
  user?: { sub: string; email: string; role: UserRole };
}

function getAccessToken(req: Request): string | null {
  const headerToken = req.headers.authorization?.startsWith('Bearer ')
    ? req.headers.authorization.slice(7)
    : null;
  if (!headerToken && typeof req.query.token === 'string') return req.query.token;
  return headerToken;
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const token = getAccessToken(req);
  if (!token) return res.status(401).json({ error: 'Unauthorized' });
  try {
    const payload = verifyAccessToken(token) as any;
    const user = await User.findById(payload.sub).select('role isActive');
    if (!user || !user.isActive) return res.status(401).json({ error: 'Unauthorized' });
    req.user = { sub: payload.sub, email: payload.email, role: user.role };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

export async function optionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
  const token = getAccessToken(req);
  if (!token) return next();
  try {
    const payload = verifyAccessToken(token) as any;
    const user = await User.findById(payload.sub).select('role isActive');
    if (user && user.isActive) {
      req.user = { sub: payload.sub, email: payload.email, role: user.role };
    }
  } catch {}
  next();
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return res.status(403).json({ error: 'Forbidden' });
    }
    next();
  };
}

// backward compat
export const requireAdmin = requireRole('super_admin');
