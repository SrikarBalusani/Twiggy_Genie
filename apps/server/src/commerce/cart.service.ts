import type { AddToCartInput } from '@twiggy/shared';
import { CartModel } from '../db/models/Cart.js';
import { DishModel, type DishDoc } from '../db/models/Dish.js';
import { OrderConfirmationModel } from '../db/models/OrderConfirmation.js';
import { RestaurantModel, type RestaurantDoc } from '../db/models/Restaurant.js';
import { ConflictError, NotFoundError, PolicyViolationError } from '../utils/errors.js';
import type { UserContext } from './catalogue.service.js';
import { calculateEta, resolveUserCoordinates } from './eta.js';
import { evaluateDishSafety } from './policy.js';
import { calculateCartPricing } from './pricing.js';

export async function invalidateUserConfirmations(userId: string): Promise<void> {
  await OrderConfirmationModel.updateMany(
    { user_id: userId, used_at: null, invalidated_at: null },
    { $set: { invalidated_at: new Date() } },
  );
}

export async function viewCart(user: UserContext) {
  const cart = await CartModel.findOne({ user_id: user.user_id }).lean();
  if (!cart || cart.items.length === 0) {
    return {
      user_id: user.user_id,
      restaurant: null,
      items: [],
      item_count: 0,
      subtotal: 0,
      delivery_fee: 0,
      taxes: 0,
      total: 0,
      eta_minutes: null,
      version: cart?.version ?? 1,
      warnings: [],
    };
  }

  const restaurant = cart.restaurant_id
    ? ((await RestaurantModel.findOne({ id: cart.restaurant_id }).lean()) as RestaurantDoc | null)
    : null;

  const dishIds = cart.items.map((i) => i.dish_id);
  const dbDishes = (await DishModel.find({ id: { $in: dishIds } }).lean()) as DishDoc[];
  const dishMap = new Map(dbDishes.map((d) => [d.id, d]));

  const warnings: string[] = [];
  if (restaurant && !restaurant.is_open) {
    warnings.push(`Restaurant ${restaurant.name} (${restaurant.id}) is currently closed.`);
  }

  const items = cart.items.map((item) => {
    const freshDish = dishMap.get(item.dish_id);
    const price = freshDish ? freshDish.price : item.price;
    const prepMinutes = freshDish ? freshDish.prep_minutes : item.prep_minutes;
    if (freshDish) {
      const safety = evaluateDishSafety(user, freshDish, restaurant);
      if (!safety.safe) {
        warnings.push(`${freshDish.name}: ${safety.reasons.join(' ')}`);
      }
    }
    return {
      dish_id: item.dish_id,
      name: freshDish?.name ?? item.name,
      veg_type: freshDish?.veg_type ?? item.veg_type,
      jain_friendly: freshDish?.jain_friendly ?? item.jain_friendly,
      spice_level: freshDish?.spice_level ?? item.spice_level,
      allergens: freshDish?.allergens ?? item.allergens,
      price,
      prep_minutes: prepMinutes,
      quantity: item.quantity,
      line_total: price * item.quantity,
    };
  });

  const pricing = calculateCartPricing(items);
  const { coords: userCoords } = resolveUserCoordinates(user);
  const maxPrep = items.length > 0 ? Math.max(...items.map((i) => i.prep_minutes)) : 0;
  const eta = restaurant
    ? calculateEta({ lat: restaurant.lat, lng: restaurant.lng }, userCoords, maxPrep).eta_minutes
    : null;

  return {
    user_id: user.user_id,
    restaurant: restaurant
      ? {
          id: restaurant.id,
          name: restaurant.name,
          city: restaurant.city,
          is_open: restaurant.is_open,
        }
      : null,
    items,
    item_count: items.reduce((s, i) => s + i.quantity, 0),
    ...pricing,
    eta_minutes: eta,
    version: cart.version,
    warnings,
  };
}

export async function addToCart(user: UserContext, input: AddToCartInput) {
  const dish = (await DishModel.findOne({ id: input.dish_id }).lean()) as DishDoc | null;
  if (!dish) {
    throw new NotFoundError(`Dish "${input.dish_id}" not found`);
  }

  const restaurant = (await RestaurantModel.findOne({
    id: dish.restaurant_id,
  }).lean()) as RestaurantDoc | null;
  if (!restaurant) {
    throw new NotFoundError(`Owning restaurant "${dish.restaurant_id}" not found`);
  }

  const existingCart = await CartModel.findOne({ user_id: user.user_id });

  // Handle removal when mode='set' and quantity=0
  if (input.mode === 'set' && input.quantity === 0) {
    if (!existingCart) {
      return viewCart(user);
    }
    const nextItems = existingCart.items.filter((i) => i.dish_id !== dish.id);
    existingCart.items.splice(0, existingCart.items.length, ...nextItems);
    if (nextItems.length === 0) {
      existingCart.restaurant_id = null;
    }
    existingCart.version += 1;
    await existingCart.save();
    await invalidateUserConfirmations(user.user_id);
    return viewCart(user);
  }

  if (input.quantity <= 0) {
    throw new PolicyViolationError(
      'INVALID_QUANTITY',
      'Quantity must be at least 1 when adding to cart (use mode="set", quantity=0 to remove).',
    );
  }

  // Enforce closed restaurant check BEFORE mutation
  if (!restaurant.is_open) {
    throw new PolicyViolationError(
      'RESTAURANT_CLOSED',
      `Cannot add "${dish.name}" because "${restaurant.name}" (${restaurant.id}) is currently closed.`,
    );
  }

  // Enforce diet + allergen safety BEFORE mutation
  const safety = evaluateDishSafety(user, dish, restaurant);
  if (!safety.safe) {
    const code = !safety.allergen_ok
      ? 'ALLERGEN_VIOLATION'
      : !safety.diet_ok
        ? 'DIET_VIOLATION'
        : 'SAFETY_POLICY_VIOLATION';
    throw new PolicyViolationError(code, safety.reasons.join(' '), {
      dish_id: dish.id,
      dish_name: dish.name,
      matched_allergens: safety.matched_allergens,
      user_diet: user.diet,
      user_allergens: user.allergens,
    });
  }

  let cart = existingCart;
  if (!cart) {
    cart = new CartModel({
      user_id: user.user_id,
      restaurant_id: restaurant.id,
      items: [],
      version: 1,
    });
  }

  // Enforce single-restaurant cart unless replace_cart is true
  if (
    cart.items.length > 0 &&
    cart.restaurant_id &&
    cart.restaurant_id !== restaurant.id &&
    !input.replace_cart
  ) {
    throw new ConflictError(
      `Your cart currently contains items from another restaurant (${cart.restaurant_id}). Pass replace_cart: true or clear the cart before adding from ${restaurant.name} (${restaurant.id}).`,
    );
  }

  if (input.replace_cart) {
    cart.items.splice(0, cart.items.length);
    cart.restaurant_id = restaurant.id;
  } else if (!cart.restaurant_id || cart.items.length === 0) {
    cart.restaurant_id = restaurant.id;
  }

  const idx = cart.items.findIndex((i) => i.dish_id === dish.id);
  const newQty =
    idx >= 0
      ? input.mode === 'set'
        ? input.quantity
        : cart.items[idx].quantity + input.quantity
      : input.quantity;

  const itemPayload = {
    dish_id: dish.id,
    name: dish.name,
    veg_type: dish.veg_type,
    jain_friendly: dish.jain_friendly,
    spice_level: dish.spice_level,
    allergens: dish.allergens,
    price: dish.price,
    prep_minutes: dish.prep_minutes,
    quantity: newQty,
  };

  if (idx >= 0) {
    cart.items[idx].name = itemPayload.name;
    cart.items[idx].veg_type = itemPayload.veg_type;
    cart.items[idx].jain_friendly = itemPayload.jain_friendly;
    cart.items[idx].spice_level = itemPayload.spice_level;
    cart.items[idx].allergens = itemPayload.allergens;
    cart.items[idx].price = itemPayload.price;
    cart.items[idx].prep_minutes = itemPayload.prep_minutes;
    cart.items[idx].quantity = itemPayload.quantity;
  } else {
    cart.items.push(itemPayload);
  }

  cart.version += 1;
  await cart.save();

  // Any cart mutation invalidates outstanding confirmation IDs
  await invalidateUserConfirmations(user.user_id);

  return viewCart(user);
}

export async function clearCart(user: UserContext) {
  const cart = await CartModel.findOne({ user_id: user.user_id });
  if (cart) {
    cart.items.splice(0, cart.items.length);
    cart.restaurant_id = null;
    cart.version += 1;
    await cart.save();
  }
  await invalidateUserConfirmations(user.user_id);
  return viewCart(user);
}
