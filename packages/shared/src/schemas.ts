import { z } from 'zod';
import { CITIES, DIETS, ORDER_STATUSES, VEG_TYPES } from './constants.js';

export const DietSchema = z.enum(DIETS);
export const CitySchema = z.enum(CITIES);
export const VegTypeSchema = z.enum(VEG_TYPES);
export const OrderStatusSchema = z.enum(ORDER_STATUSES);

export const SignupSchema = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(120),
  password: z.string().min(6).max(128),
  city: CitySchema.default('Bengaluru'),
  address: z.string().trim().min(2).max(200).default('City Centre'),
  diet: DietSchema.default('veg'),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  default_budget: z.number().min(50).max(50000).default(500),
});

export const LoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const UpdateProfileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  city: CitySchema.optional(),
  address: z.string().trim().min(2).max(200).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  diet: DietSchema.optional(),
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
  default_budget: z.number().min(50).max(50000).optional(),
});

export const EvalTokenRequestSchema = z.object({
  diet: DietSchema,
  allergens: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  city: z.string().trim().min(2).max(60),
  budget: z.number().min(50).max(50000).optional(),
});

export const SearchRestaurantsInputSchema = z.object({
  city: z.string().trim().optional().describe('City to search in (defaults to user profile city)'),
  query: z.string().trim().max(120).optional().describe('Keyword matching restaurant name, cuisine, or dish name'),
  cuisine: z.string().trim().max(60).optional().describe('Cuisine filter e.g. South Indian, Chinese, Biryani, Desserts'),
  veg_only: z.boolean().optional().describe('If true, require restaurants with matching diet-safe dishes'),
  max_price: z.number().positive().optional().describe('Maximum dish price in INR'),
  price_band: z.number().int().min(1).max(4).optional().describe('Restaurant price band 1 (budget) to 4 (premium)'),
  min_rating: z.number().min(1).max(5).optional().describe('Minimum restaurant rating'),
  max_eta_minutes: z.number().int().positive().optional().describe('Maximum estimated delivery time in minutes'),
  max_spice_level: z.number().int().min(1).max(5).optional().describe('Maximum dish spice level 1-5'),
  min_spice_level: z.number().int().min(1).max(5).optional().describe('Minimum dish spice level 1-5'),
  open_only: z.boolean().optional().default(false).describe('Whether to exclude closed restaurants'),
  limit: z.number().int().min(1).max(30).optional().default(10).describe('Max restaurants to return'),
});

export const GetMenuInputSchema = z.object({
  restaurant_id: z.string().trim().regex(/^R\d{3}$/, 'Restaurant ID must be like R001'),
  include_unsafe: z.boolean().optional().default(false).describe('Include dishes filtered out by user diet/allergens (marked safe=false)'),
});

export const AddToCartInputSchema = z.object({
  dish_id: z.string().trim().regex(/^D\d{4}$/, 'Dish ID must be like D0001'),
  quantity: z.number().int().min(0).max(50).describe('Quantity to add, or target quantity when mode="set" (0 removes the dish)'),
  mode: z.enum(['add', 'set']).optional().default('add').describe('"add" increments quantity; "set" sets exact quantity (0 removes item)'),
  replace_cart: z.boolean().optional().default(false).describe('If true, clears existing items before adding this dish (useful for swaps or switching restaurants)'),
});

export const UpdateCartItemSchema = z.object({
  dish_id: z.string().trim().regex(/^D\d{4}$/),
  quantity: z.number().int().min(0).max(50),
});

export const ViewCartInputSchema = z.object({});

export const PreviewOrderInputSchema = z.object({});

export const PlaceOrderInputSchema = z.object({
  confirmation_id: z.string().trim().min(8).max(128).describe('Opaque confirmation ID returned by preview_order'),
  high_value_confirmed: z.boolean().optional().default(false).describe('Must be true only after user explicitly re-confirms an order exceeding ₹2,000'),
});

export const TrackOrderInputSchema = z.object({
  order_id: z.string().trim().min(4).max(64).describe('Order ID returned by place_order'),
});

export const CancelOrderInputSchema = z.object({
  order_id: z.string().trim().min(4).max(64).describe('Order ID to cancel'),
});

export const ChatMessageInputSchema = z.object({
  session_id: z.string().trim().min(1).max(80).optional(),
  message: z.string().trim().min(1).max(2000),
});

export type SignupInput = z.infer<typeof SignupSchema>;
export type LoginInput = z.infer<typeof LoginSchema>;
export type UpdateProfileInput = z.infer<typeof UpdateProfileSchema>;
export type EvalTokenRequest = z.infer<typeof EvalTokenRequestSchema>;
export type SearchRestaurantsInput = z.infer<typeof SearchRestaurantsInputSchema>;
export type GetMenuInput = z.infer<typeof GetMenuInputSchema>;
export type AddToCartInput = z.infer<typeof AddToCartInputSchema>;
export type UpdateCartItemInput = z.infer<typeof UpdateCartItemSchema>;
export type PlaceOrderInput = z.infer<typeof PlaceOrderInputSchema>;
export type TrackOrderInput = z.infer<typeof TrackOrderInputSchema>;
export type CancelOrderInput = z.infer<typeof CancelOrderInputSchema>;
