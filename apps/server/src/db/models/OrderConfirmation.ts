import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const SnapshotItemSchema = new Schema(
  {
    dish_id: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true },
    line_total: { type: Number, required: true },
  },
  { _id: false },
);

const OrderConfirmationSchema = new Schema(
  {
    token_hash: { type: String, required: true, unique: true, index: true },
    user_id: { type: String, required: true, index: true },
    restaurant_id: { type: String, required: true },
    cart_version: { type: Number, required: true },
    cart_snapshot_hash: { type: String, required: true },
    items_snapshot: { type: [SnapshotItemSchema], required: true },
    subtotal: { type: Number, required: true },
    delivery_fee: { type: Number, required: true },
    taxes: { type: Number, required: true },
    total: { type: Number, required: true },
    eta_minutes: { type: Number, required: true },
    requires_high_value_confirmation: { type: Boolean, required: true, default: false },
    expires_at: { type: Date, required: true, index: true },
    used_at: { type: Date, default: null },
    invalidated_at: { type: Date, default: null },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  },
);

OrderConfirmationSchema.index({ user_id: 1, used_at: 1, invalidated_at: 1 });

export type OrderConfirmationDoc = InferSchemaType<typeof OrderConfirmationSchema>;
export const OrderConfirmationModel = mongoose.model('OrderConfirmation', OrderConfirmationSchema);
