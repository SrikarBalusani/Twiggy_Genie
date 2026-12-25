import type { NextFunction, Request, Response } from 'express';
import type { UserContext } from '../commerce/catalogue.service.js';
import { UserModel } from '../db/models/User.js';
import { serializeUser, verifyAuthToken } from '../modules/auth/auth.service.js';
import { UnauthorizedError } from '../utils/errors.js';

export const SESSION_COOKIE_NAME = 'twiggy_session';

export interface AuthenticatedRequest extends Request {
  user?: UserContext & {
    name: string;
    email: string;
    default_budget: number;
    is_eval: boolean;
  };
  rawToken?: string;
}

export function extractTokenFromRequest(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) return token;
  }
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (typeof cookieToken === 'string' && cookieToken.trim()) {
    return cookieToken.trim();
  }
  return null;
}

export async function authenticateRequest(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractTokenFromRequest(req);
    if (!token) {
      throw new UnauthorizedError('Missing Bearer token or session cookie');
    }

    const payload = verifyAuthToken(token);
    const user = await UserModel.findOne({ user_id: payload.sub }).lean();
    if (!user) {
      throw new UnauthorizedError('Authenticated user no longer exists');
    }

    req.user = serializeUser(user);
    req.rawToken = token;
    next();
  } catch (err) {
    next(err);
  }
}

export async function authenticateBearerOnly(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedError('Authorization: Bearer <token> header is required for /mcp');
    }
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) {
      throw new UnauthorizedError('Empty Bearer token');
    }

    const payload = verifyAuthToken(token);
    const user = await UserModel.findOne({ user_id: payload.sub }).lean();
    if (!user) {
      throw new UnauthorizedError('Authenticated user no longer exists');
    }

    req.user = serializeUser(user);
    req.rawToken = token;
    next();
  } catch (err) {
    next(err);
  }
}
