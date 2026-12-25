import { Router } from 'express';
import { EvalTokenRequestSchema } from '@twiggy/shared';
import { evalTokenRateLimiter } from '../../middleware/rateLimit.js';
import { createEvalUserAndToken } from '../auth/auth.service.js';

export const evalRouter = Router();

evalRouter.post('/token', evalTokenRateLimiter, async (req, res, next) => {
  try {
    const input = EvalTokenRequestSchema.parse(req.body);
    const { token } = await createEvalUserAndToken(input);
    res.status(201).json({ token });
  } catch (err) {
    next(err);
  }
});
