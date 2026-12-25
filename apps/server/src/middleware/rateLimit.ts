import rateLimit from 'express-rate-limit';
import { getEnv } from '../config/env.js';

function createLimiter(maxPerMinute: number) {
  const env = getEnv();
  return rateLimit({
    windowMs: 60 * 1000,
    max: env.NODE_ENV === 'test' ? 1000 : maxPerMinute,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: {
        code: 'RATE_LIMITED',
        message: 'Too many requests, please try again shortly.',
      },
    },
  });
}

export const authRateLimiter = createLimiter(40);
export const evalTokenRateLimiter = createLimiter(120);
export const chatRateLimiter = createLimiter(60);
