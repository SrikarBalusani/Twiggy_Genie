import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { VEG_TYPES } from '@twiggy/shared';

const DishSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    restaurant_id: { type: String, required: true, index: true },
    name: { type: String, required: true, index: true },
    veg_type: { type: String, required: true, enum: VEG_TYPES, index: true },
    jain_friendly: { type: Boolean, required: true, index: true },
    spice_level: { type: Number, required: true, min: 1, max: 5 },
    allergens: { type: [String], default: [] },
    price: { type: Number, required: true, min: 1 },
    prep_minutes: { type: Number, required: true, min: 1 },
    rating: { type: Number, required: true },
  },
  {
    timestamps: false,
  },
);

DishSchema.index({ restaurant_id: 1, veg_type: 1, jain_friendly: 1 });

export type DishDoc = InferSchemaType<typeof DishSchema>;
export const DishModel = mongoose.model('Dish', DishSchema);
