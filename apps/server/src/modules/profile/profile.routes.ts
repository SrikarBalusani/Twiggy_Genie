import { Router } from 'express';
import { UpdateProfileSchema } from '@twiggy/shared';
import { authenticateRequest, type AuthenticatedRequest } from '../../middleware/auth.js';
import { updateUserProfile } from '../auth/auth.service.js';

export const profileRouter = Router();

profileRouter.use(authenticateRequest);

profileRouter.get('/', (req: AuthenticatedRequest, res) => {
  res.json({ profile: req.user });
});

profileRouter.patch('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = UpdateProfileSchema.parse(req.body);
    const profile = await updateUserProfile(req.user!.user_id, input);
    res.json({ profile });
  } catch (err) {
    next(err);
  }
});
