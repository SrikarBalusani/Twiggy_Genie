import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { VEG_TYPES } from '@twiggy/shared';

const CartItemSchema = new Schema(
  {
    dish_id: { type: String, required: true },
    name: { type: String, required: true },
    veg_type: { type: String, required: true, enum: VEG_TYPES },
    jain_friendly: { type: Boolean, required: true },
    spice_level: { type: Number, required: true },
    allergens: { type: [String], default: [] },
    price: { type: Number, required: true },
    prep_minutes: { type: Number, required: true },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const CartSchema = new Schema(
  {
    user_id: { type: String, required: true, unique: true, index: true },
    restaurant_id: { type: String, default: null },
    items: { type: [CartItemSchema], default: [] },
    version: { type: Number, required: true, default: 1 },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  },
);

export type CartDoc = InferSchemaType<typeof CartSchema>;
export const CartModel = mongoose.model('Cart', CartSchema);
