import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const RestaurantSchema = new Schema(
  {
    id: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true, index: true },
    city: { type: String, required: true, index: true },
    cuisine: { type: String, required: true, index: true },
    description: { type: String, required: true },
    lat: { type: Number, required: true },
    lng: { type: Number, required: true },
    rating: { type: Number, required: true, index: true },
    open_hours: { type: String, required: true },
    is_open: { type: Boolean, required: true, index: true },
    price_band: { type: Number, required: true, min: 1, max: 4 },
  },
  {
    timestamps: false,
  },
);

RestaurantSchema.index({ city: 1, cuisine: 1, is_open: 1 });

export type RestaurantDoc = InferSchemaType<typeof RestaurantSchema>;
export const RestaurantModel = mongoose.model('Restaurant', RestaurantSchema);
