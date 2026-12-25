import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import {
  CITY_COORDINATES,
  normalizeAllergen,
  normalizeCity,
  type EvalTokenRequest,
  type LoginInput,
  type SignupInput,
  type UpdateProfileInput,
} from '@twiggy/shared';
import { getEnv } from '../../config/env.js';
import { UserModel } from '../../db/models/User.js';
import { BadRequestError, ConflictError, UnauthorizedError } from '../../utils/errors.js';

export interface AuthTokenPayload {
  sub: string;
  email: string;
  is_eval?: boolean;
}

export function signAuthToken(payload: AuthTokenPayload, expiresIn = '7d'): string {
  const env = getEnv();
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: expiresIn as jwt.SignOptions['expiresIn'] });
}

export function verifyAuthToken(token: string): AuthTokenPayload {
  const env = getEnv();
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as AuthTokenPayload;
    if (!decoded || typeof decoded.sub !== 'string') {
      throw new UnauthorizedError('Invalid authentication token');
    }
    return decoded;
  } catch {
    throw new UnauthorizedError('Invalid or expired authentication token');
  }
}

export function serializeUser(user: {
  user_id: string;
  name: string;
  email: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: string;
  allergens: string[];
  default_budget: number;
  is_eval: boolean;
}) {
  return {
    user_id: user.user_id,
    name: user.name,
    email: user.email,
    city: user.city,
    address: user.address,
    lat: user.lat,
    lng: user.lng,
    diet: user.diet,
    allergens: user.allergens,
    default_budget: user.default_budget,
    is_eval: user.is_eval,
  };
}

export async function signupUser(input: SignupInput) {
  const existing = await UserModel.findOne({ email: input.email.toLowerCase() }).lean();
  if (existing) {
    throw new ConflictError('An account with this email already exists.');
  }

  const city = normalizeCity(input.city) ?? 'Bengaluru';
  const coords = CITY_COORDINATES[city];
  const passwordHash = await bcrypt.hash(input.password, 10);
  const userId = `usr_${crypto.randomUUID()}`;

  const created = await UserModel.create({
    user_id: userId,
    name: input.name,
    email: input.email.toLowerCase(),
    password_hash: passwordHash,
    city,
    address: input.address,
    lat: coords.lat,
    lng: coords.lng,
    diet: input.diet,
    allergens: Array.from(new Set(input.allergens.map(normalizeAllergen).filter(Boolean))),
    default_budget: input.default_budget,
    is_eval: false,
  });

  const token = signAuthToken({ sub: created.user_id, email: created.email, is_eval: false });
  return { user: serializeUser(created.toObject()), token };
}

export async function loginUser(input: LoginInput) {
  const user = await UserModel.findOne({ email: input.email.toLowerCase() });
  if (!user) {
    throw new UnauthorizedError('Invalid email or password.');
  }

  const valid = await bcrypt.compare(input.password, user.password_hash);
  if (!valid) {
    throw new UnauthorizedError('Invalid email or password.');
  }

  const token = signAuthToken({ sub: user.user_id, email: user.email, is_eval: user.is_eval });
  return { user: serializeUser(user.toObject()), token };
}

export async function createEvalUserAndToken(input: EvalTokenRequest) {
  const city = normalizeCity(input.city);
  if (!city) {
    throw new BadRequestError(
      `Unsupported city "${input.city}". Must be one of: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune.`,
    );
  }

  const coords = CITY_COORDINATES[city];
  const userId = `eval_${crypto.randomUUID()}`;
  const email = `${userId}@eval.twiggy.local`;
  const passwordHash = await bcrypt.hash(crypto.randomBytes(16).toString('hex'), 6);

  const created = await UserModel.create({
    user_id: userId,
    name: `Eval User (${input.diet}, ${city})`,
    email,
    password_hash: passwordHash,
    city,
    address: `${city} City Centre`,
    lat: coords.lat,
    lng: coords.lng,
    diet: input.diet,
    allergens: Array.from(new Set(input.allergens.map(normalizeAllergen).filter(Boolean))),
    default_budget: input.budget ?? 500,
    is_eval: true,
  });

  const token = signAuthToken(
    { sub: created.user_id, email: created.email, is_eval: true },
    '24h',
  );

  return { token, user: serializeUser(created.toObject()) };
}

export async function updateUserProfile(userId: string, input: UpdateProfileInput) {
  const updateFields: Record<string, unknown> = {};
  if (input.name !== undefined) updateFields.name = input.name;
  if (input.city !== undefined) {
    const city = normalizeCity(input.city);
    if (!city) throw new BadRequestError(`Unsupported city "${input.city}"`);
    updateFields.city = city;
    if (input.lat === undefined || input.lng === undefined) {
      updateFields.lat = CITY_COORDINATES[city].lat;
      updateFields.lng = CITY_COORDINATES[city].lng;
    }
  }
  if (input.address !== undefined) updateFields.address = input.address;
  if (input.lat !== undefined) updateFields.lat = input.lat;
  if (input.lng !== undefined) updateFields.lng = input.lng;
  if (input.diet !== undefined) updateFields.diet = input.diet;
  if (input.allergens !== undefined) {
    updateFields.allergens = Array.from(
      new Set(input.allergens.map(normalizeAllergen).filter(Boolean)),
    );
  }
  if (input.default_budget !== undefined) updateFields.default_budget = input.default_budget;

  const updated = await UserModel.findOneAndUpdate(
    { user_id: userId },
    { $set: updateFields },
    { new: true },
  ).lean();

  if (!updated) {
    throw new UnauthorizedError('User account not found.');
  }

  return serializeUser(updated);
}
