import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import { ORDER_STATUSES } from '@twiggy/shared';

const OrderItemSchema = new Schema(
  {
    dish_id: { type: String, required: true },
    name: { type: String, required: true },
    price: { type: Number, required: true },
    quantity: { type: Number, required: true },
    line_total: { type: Number, required: true },
  },
  { _id: false },
);

const StatusHistoryEntrySchema = new Schema(
  {
    status: { type: String, required: true, enum: ORDER_STATUSES },
    timestamp: { type: Date, required: true },
    note: { type: String, required: true },
  },
  { _id: false },
);

const OrderSchema = new Schema(
  {
    order_id: { type: String, required: true, unique: true, index: true },
    user_id: { type: String, required: true, index: true },
    restaurant_id: { type: String, required: true },
    restaurant_name: { type: String, required: true },
    city: { type: String, required: true },
    delivery_address: { type: String, required: true },
    items: { type: [OrderItemSchema], required: true },
    subtotal: { type: Number, required: true },
    delivery_fee: { type: Number, required: true },
    taxes: { type: Number, required: true },
    total: { type: Number, required: true },
    eta_minutes: { type: Number, required: true },
    status: { type: String, required: true, enum: ORDER_STATUSES, default: 'PLACED', index: true },
    status_history: { type: [StatusHistoryEntrySchema], default: [] },
    confirmation_token_hash: { type: String, required: true },
    placed_at: { type: Date, required: true, default: () => new Date() },
  },
  {
    timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  },
);

OrderSchema.index({ user_id: 1, placed_at: -1 });

export type OrderDoc = InferSchemaType<typeof OrderSchema>;
export const OrderModel = mongoose.model('Order', OrderSchema);
