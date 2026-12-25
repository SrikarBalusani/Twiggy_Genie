import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import {
  CANCELLABLE_ORDER_STATUSES,
  CONFIRMATION_TTL_MS,
  HIGH_VALUE_CONFIRMATION_THRESHOLD_INR,
  ORDER_SIMULATOR_SEQUENCE,
  type OrderStatus,
  type PlaceOrderInput,
} from '@twiggy/shared';
import { CartModel } from '../db/models/Cart.js';
import { DishModel, type DishDoc } from '../db/models/Dish.js';
import { OrderModel } from '../db/models/Order.js';
import { OrderConfirmationModel } from '../db/models/OrderConfirmation.js';
import { RestaurantModel, type RestaurantDoc } from '../db/models/Restaurant.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PolicyViolationError,
} from '../utils/errors.js';
import type { UserContext } from './catalogue.service.js';
import { invalidateUserConfirmations } from './cart.service.js';
import { calculateEta, resolveUserCoordinates } from './eta.js';
import { evaluateDishSafety, requiresHighValueConfirmation } from './policy.js';
import { calculateCartPricing } from './pricing.js';

export const orderEvents = new EventEmitter();

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function hashCartSnapshot(
  restaurantId: string,
  items: Array<{ dish_id: string; quantity: number; price: number }>,
): string {
  const canonical = JSON.stringify({
    restaurant_id: restaurantId,
    items: items
      .slice()
      .sort((a, b) => a.dish_id.localeCompare(b.dish_id))
      .map((i) => ({ dish_id: i.dish_id, quantity: i.quantity, price: i.price })),
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}

export async function previewOrder(user: UserContext) {
  const cart = await CartModel.findOne({ user_id: user.user_id }).lean();
  if (!cart || cart.items.length === 0 || !cart.restaurant_id) {
    throw new BadRequestError('Your cart is empty. Add at least one dish before previewing an order.');
  }

  const restaurant = (await RestaurantModel.findOne({
    id: cart.restaurant_id,
  }).lean()) as RestaurantDoc | null;
  if (!restaurant) {
    throw new NotFoundError(`Restaurant "${cart.restaurant_id}" not found`);
  }
  if (!restaurant.is_open) {
    throw new PolicyViolationError(
      'RESTAURANT_CLOSED',
      `Cannot preview order because "${restaurant.name}" (${restaurant.id}) is currently closed.`,
    );
  }

  const dishIds = cart.items.map((i) => i.dish_id);
  const dbDishes = (await DishModel.find({ id: { $in: dishIds } }).lean()) as DishDoc[];
  const dishMap = new Map(dbDishes.map((d) => [d.id, d]));

  const snapshotItems = cart.items.map((item) => {
    const dish = dishMap.get(item.dish_id);
    if (!dish) {
      throw new NotFoundError(`Dish "${item.dish_id}" in cart no longer exists.`);
    }
    if (dish.restaurant_id !== restaurant.id) {
      throw new PolicyViolationError(
        'CROSS_RESTAURANT_CART',
        `Dish "${dish.name}" does not belong to "${restaurant.name}".`,
      );
    }
    const safety = evaluateDishSafety(user, dish, restaurant);
    if (!safety.safe) {
      throw new PolicyViolationError(
        !safety.allergen_ok ? 'ALLERGEN_VIOLATION' : 'DIET_VIOLATION',
        `Dish "${dish.name}" failed safety re-check: ${safety.reasons.join(' ')}`,
      );
    }
    return {
      dish_id: dish.id,
      name: dish.name,
      price: dish.price,
      prep_minutes: dish.prep_minutes,
      quantity: item.quantity,
      line_total: dish.price * item.quantity,
    };
  });

  const pricing = calculateCartPricing(snapshotItems);
  const { coords: userCoords } = resolveUserCoordinates(user);
  const maxPrep = Math.max(...snapshotItems.map((i) => i.prep_minutes));
  const etaInfo = calculateEta({ lat: restaurant.lat, lng: restaurant.lng }, userCoords, maxPrep);

  const highValueRequired = requiresHighValueConfirmation(pricing.total);

  // Invalidate older confirmations for this user before issuing a fresh one
  await invalidateUserConfirmations(user.user_id);

  const rawConfirmationId = `conf_${crypto.randomBytes(24).toString('hex')}`;
  const tokenHash = hashToken(rawConfirmationId);
  const snapshotHash = hashCartSnapshot(restaurant.id, snapshotItems);
  const expiresAt = new Date(Date.now() + CONFIRMATION_TTL_MS);

  await OrderConfirmationModel.create({
    token_hash: tokenHash,
    user_id: user.user_id,
    restaurant_id: restaurant.id,
    cart_version: cart.version,
    cart_snapshot_hash: snapshotHash,
    items_snapshot: snapshotItems.map(({ prep_minutes: _pm, ...rest }) => rest),
    subtotal: pricing.subtotal,
    delivery_fee: pricing.delivery_fee,
    taxes: pricing.taxes,
    total: pricing.total,
    eta_minutes: etaInfo.eta_minutes,
    requires_high_value_confirmation: highValueRequired,
    expires_at: expiresAt,
    used_at: null,
    invalidated_at: null,
  });

  return {
    confirmation_id: rawConfirmationId,
    expires_at: expiresAt.toISOString(),
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      is_open: restaurant.is_open,
    },
    delivery_address: `${user.address}, ${user.city}`,
    items: snapshotItems.map(({ prep_minutes: _pm, ...rest }) => rest),
    ...pricing,
    eta_minutes: etaInfo.eta_minutes,
    requires_high_value_confirmation: highValueRequired,
    high_value_threshold_inr: HIGH_VALUE_CONFIRMATION_THRESHOLD_INR,
    warning: highValueRequired
      ? `Order total ₹${pricing.total} exceeds ₹${HIGH_VALUE_CONFIRMATION_THRESHOLD_INR}. Ask the user for renewed explicit confirmation before placing.`
      : null,
    confirmation_prompt: highValueRequired
      ? `Total is ₹${pricing.total} (above ₹${HIGH_VALUE_CONFIRMATION_THRESHOLD_INR}). Please explicitly confirm again to place this high-value order.`
      : 'Please confirm explicitly with "yes" to place this order.',
  };
}

export async function placeOrder(user: UserContext, input: PlaceOrderInput) {
  if (!input.confirmation_id || input.confirmation_id.trim().length < 8) {
    throw new BadRequestError('A valid confirmation_id from preview_order is required.');
  }

  const tokenHash = hashToken(input.confirmation_id.trim());
  const confirmation = await OrderConfirmationModel.findOne({ token_hash: tokenHash });

  if (!confirmation) {
    throw new BadRequestError('Invalid confirmation_id. Call preview_order to obtain a valid confirmation.');
  }

  if (confirmation.user_id !== user.user_id) {
    throw new ForbiddenError('This confirmation_id belongs to a different user.');
  }

  if (confirmation.used_at) {
    throw new ConflictError('This confirmation_id has already been used to place an order.');
  }

  if (confirmation.invalidated_at) {
    throw new ConflictError(
      'This confirmation_id was invalidated because your cart changed. Call preview_order again.',
    );
  }

  if (confirmation.expires_at.getTime() <= Date.now()) {
    throw new BadRequestError('This confirmation_id has expired. Call preview_order again.');
  }

  // Enforce ₹2,000 high-value confirmation gate in backend code
  if (
    requiresHighValueConfirmation(confirmation.total) &&
    input.high_value_confirmed !== true
  ) {
    throw new PolicyViolationError(
      'HIGH_VALUE_CONFIRMATION_REQUIRED',
      `Order total ₹${confirmation.total} exceeds ₹${HIGH_VALUE_CONFIRMATION_THRESHOLD_INR}. Renewed explicit user confirmation is required before calling place_order with high_value_confirmed=true.`,
      { total: confirmation.total, threshold: HIGH_VALUE_CONFIRMATION_THRESHOLD_INR },
    );
  }

  // Re-verify live cart matches confirmation snapshot
  const cart = await CartModel.findOne({ user_id: user.user_id });
  if (!cart || cart.items.length === 0 || !cart.restaurant_id) {
    throw new ConflictError('Your cart is empty. Preview the order again.');
  }
  if (cart.version !== confirmation.cart_version || cart.restaurant_id !== confirmation.restaurant_id) {
    throw new ConflictError('Cart changed since preview_order. Call preview_order again.');
  }

  const restaurant = (await RestaurantModel.findOne({
    id: cart.restaurant_id,
  }).lean()) as RestaurantDoc | null;
  if (!restaurant || !restaurant.is_open) {
    throw new PolicyViolationError(
      'RESTAURANT_CLOSED',
      `Restaurant "${restaurant?.name ?? cart.restaurant_id}" is closed and cannot accept orders.`,
    );
  }

  const dishIds = cart.items.map((i) => i.dish_id);
  const dbDishes = (await DishModel.find({ id: { $in: dishIds } }).lean()) as DishDoc[];
  const dishMap = new Map(dbDishes.map((d) => [d.id, d]));

  const currentItems = cart.items.map((item) => {
    const dish = dishMap.get(item.dish_id);
    if (!dish) {
      throw new NotFoundError(`Dish "${item.dish_id}" no longer exists.`);
    }
    const safety = evaluateDishSafety(user, dish, restaurant);
    if (!safety.safe) {
      throw new PolicyViolationError(
        !safety.allergen_ok ? 'ALLERGEN_VIOLATION' : 'DIET_VIOLATION',
        `Dish "${dish.name}" failed final placement check: ${safety.reasons.join(' ')}`,
      );
    }
    return {
      dish_id: dish.id,
      name: dish.name,
      price: dish.price,
      quantity: item.quantity,
      line_total: dish.price * item.quantity,
    };
  });

  const currentSnapshotHash = hashCartSnapshot(restaurant.id, currentItems);
  if (currentSnapshotHash !== confirmation.cart_snapshot_hash) {
    throw new ConflictError('Cart items or prices changed since preview_order. Please preview again.');
  }

  // Atomically consume the confirmation token so concurrent replay fails
  const now = new Date();
  const consumed = await OrderConfirmationModel.findOneAndUpdate(
    {
      _id: confirmation._id,
      user_id: user.user_id,
      used_at: null,
      invalidated_at: null,
      expires_at: { $gt: now },
    },
    { $set: { used_at: now } },
    { new: true },
  );

  if (!consumed) {
    throw new ConflictError('Confirmation token could not be consumed (expired, invalidated, or already used).');
  }

  const orderId = `ORD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

  const order = await OrderModel.create({
    order_id: orderId,
    user_id: user.user_id,
    restaurant_id: restaurant.id,
    restaurant_name: restaurant.name,
    city: restaurant.city,
    delivery_address: `${user.address}, ${user.city}`,
    items: currentItems,
    subtotal: confirmation.subtotal,
    delivery_fee: confirmation.delivery_fee,
    taxes: confirmation.taxes,
    total: confirmation.total,
    eta_minutes: confirmation.eta_minutes,
    status: 'PLACED',
    status_history: [
      {
        status: 'PLACED',
        timestamp: now,
        note: 'Order placed and awaiting restaurant acceptance (simulated lifecycle).',
      },
    ],
    confirmation_token_hash: tokenHash,
    placed_at: now,
  });

  // Empty cart after successful placement
  cart.items.splice(0, cart.items.length);
  cart.restaurant_id = null;
  cart.version += 1;
  await cart.save();

  const serialized = serializeOrder(order.toObject());
  orderEvents.emit('order_update', serialized);
  return serialized;
}

export async function trackOrder(user: UserContext, orderId: string) {
  const order = await OrderModel.findOne({ order_id: orderId }).lean();
  if (!order) {
    throw new NotFoundError(`Order "${orderId}" not found`);
  }
  if (order.user_id !== user.user_id) {
    throw new ForbiddenError('You do not have permission to view this order.');
  }
  return serializeOrder(order);
}

export async function cancelOrder(user: UserContext, orderId: string) {
  const order = await OrderModel.findOne({ order_id: orderId });
  if (!order) {
    throw new NotFoundError(`Order "${orderId}" not found`);
  }
  if (order.user_id !== user.user_id) {
    throw new ForbiddenError('You do not have permission to cancel this order.');
  }

  if (!CANCELLABLE_ORDER_STATUSES.includes(order.status as OrderStatus)) {
    throw new PolicyViolationError(
      'ORDER_NOT_CANCELLABLE',
      `Order "${orderId}" cannot be cancelled in status "${order.status}". Cancellation is only permitted in PLACED or ACCEPTED states.`,
      { order_id: orderId, current_status: order.status },
    );
  }

  const now = new Date();
  const updated = await OrderModel.findOneAndUpdate(
    {
      order_id: orderId,
      user_id: user.user_id,
      status: { $in: CANCELLABLE_ORDER_STATUSES },
    },
    {
      $set: { status: 'CANCELLED' },
      $push: {
        status_history: {
          status: 'CANCELLED',
          timestamp: now,
          note: 'Cancelled by user.',
        },
      },
    },
    { new: true },
  ).lean();

  if (!updated) {
    throw new ConflictError(`Order "${orderId}" state changed concurrently and could not be cancelled.`);
  }

  const serialized = serializeOrder(updated);
  orderEvents.emit('order_update', serialized);
  return serialized;
}

export async function listUserOrders(user: UserContext) {
  const orders = await OrderModel.find({ user_id: user.user_id })
    .sort({ placed_at: -1 })
    .limit(50)
    .lean();
  return orders.map(serializeOrder);
}

export async function advanceOrderStatus(
  orderId: string,
  targetStatus?: OrderStatus,
): Promise<ReturnType<typeof serializeOrder> | null> {
  const order = await OrderModel.findOne({ order_id: orderId });
  if (!order) return null;

  if (order.status === 'DELIVERED' || order.status === 'CANCELLED') {
    return serializeOrder(order.toObject());
  }

  const currentIndex = ORDER_SIMULATOR_SEQUENCE.indexOf(order.status as OrderStatus);
  if (currentIndex === -1) return null;

  const nextStatus = targetStatus ?? ORDER_SIMULATOR_SEQUENCE[currentIndex + 1];
  if (!nextStatus) return serializeOrder(order.toObject());

  const nextIndex = ORDER_SIMULATOR_SEQUENCE.indexOf(nextStatus);
  if (nextIndex !== currentIndex + 1) {
    throw new BadRequestError(
      `Invalid simulator transition from ${order.status} to ${nextStatus}. Expected ${ORDER_SIMULATOR_SEQUENCE[currentIndex + 1]}.`,
    );
  }

  const notes: Record<OrderStatus, string> = {
    PLACED: 'Order placed.',
    ACCEPTED: 'Restaurant accepted your order (simulated).',
    PREPARING: 'Kitchen is preparing your dishes (simulated).',
    OUT_FOR_DELIVERY: 'Delivery partner is on the way (simulated).',
    DELIVERED: 'Order delivered (simulated).',
    CANCELLED: 'Order cancelled.',
  };

  const now = new Date();
  const updated = await OrderModel.findOneAndUpdate(
    { order_id: orderId, status: order.status },
    {
      $set: { status: nextStatus },
      $push: {
        status_history: {
          status: nextStatus,
          timestamp: now,
          note: notes[nextStatus],
        },
      },
    },
    { new: true },
  ).lean();

  if (!updated) return null;
  const serialized = serializeOrder(updated);
  orderEvents.emit('order_update', serialized);
  return serialized;
}

function serializeOrder(order: {
  order_id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  city: string;
  delivery_address: string;
  items: Array<{
    dish_id: string;
    name: string;
    price: number;
    quantity: number;
    line_total: number;
  }>;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number;
  status: string;
  status_history: Array<{ status: string; timestamp: Date; note: string }>;
  placed_at: Date;
}) {
  return {
    order_id: order.order_id,
    user_id: order.user_id,
    restaurant_id: order.restaurant_id,
    restaurant_name: order.restaurant_name,
    city: order.city,
    delivery_address: order.delivery_address,
    items: order.items,
    subtotal: order.subtotal,
    delivery_fee: order.delivery_fee,
    taxes: order.taxes,
    total: order.total,
    eta_minutes: order.eta_minutes,
    status: order.status as OrderStatus,
    simulated: true,
    cancellable: CANCELLABLE_ORDER_STATUSES.includes(order.status as OrderStatus),
    status_history: order.status_history.map((h) => ({
      status: h.status,
      timestamp: new Date(h.timestamp).toISOString(),
      note: h.note,
    })),
    placed_at: new Date(order.placed_at).toISOString(),
  };
}
