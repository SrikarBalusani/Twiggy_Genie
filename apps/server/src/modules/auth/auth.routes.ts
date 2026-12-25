import { Router, type Response } from 'express';
import { LoginSchema, SignupSchema } from '@twiggy/shared';
import { getEnv } from '../../config/env.js';
import {
  authenticateRequest,
  SESSION_COOKIE_NAME,
  type AuthenticatedRequest,
} from '../../middleware/auth.js';
import { authRateLimiter } from '../../middleware/rateLimit.js';
import { loginUser, signupUser } from './auth.service.js';

export const authRouter = Router();

function setSessionCookie(res: Response, token: string): void {
  const isProd = getEnv().NODE_ENV === 'production';
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
  });
}

authRouter.post('/signup', authRateLimiter, async (req, res, next) => {
  try {
    const input = SignupSchema.parse(req.body);
    const result = await signupUser(input);
    setSessionCookie(res, result.token);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/login', authRateLimiter, async (req, res, next) => {
  try {
    const input = LoginSchema.parse(req.body);
    const result = await loginUser(input);
    setSessionCookie(res, result.token);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', (_req, res) => {
  const isProd = getEnv().NODE_ENV === 'production';
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/',
  });
  res.json({ ok: true });
});

authRouter.get('/me', authenticateRequest, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});
