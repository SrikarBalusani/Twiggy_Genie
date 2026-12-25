import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { CITIES, DIETS } from '@twiggy/shared';

const UserSchema = new Schema(
  {
    user_id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true, index: true },
    password_hash: { type: String, required: true },
    city: { type: String, required: true, enum: CITIES, default: 'Bengaluru' },
    address: { type: String, required: true, default: 'City Centre' },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    diet: { type: String, required: true, enum: DIETS, default: 'veg' },
    allergens: { type: [String], default: [] },
    default_budget: { type: Number, default: 500 },
    is_eval: { type: Boolean, default: false, index: true },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  },
);

export type UserDoc = InferSchemaType<typeof UserSchema>;
export const UserModel = mongoose.model('User', UserSchema);
