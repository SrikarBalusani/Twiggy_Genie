import {
  normalizeCity,
  type GetMenuInput,
  type SearchRestaurantsInput,
} from '@twiggy/shared';
import { DishModel, type DishDoc } from '../db/models/Dish.js';
import { RestaurantModel, type RestaurantDoc } from '../db/models/Restaurant.js';
import { NotFoundError } from '../utils/errors.js';
import { calculateEta, resolveUserCoordinates } from './eta.js';
import { evaluateDishSafety, tagUntrustedText, type PolicyUser } from './policy.js';

export interface UserContext extends PolicyUser {
  user_id: string;
  city: string;
  address: string;
  lat?: number | null;
  lng?: number | null;
  default_budget?: number;
}

export async function searchRestaurants(
  user: UserContext,
  input: Partial<SearchRestaurantsInput>,
) {
  const targetCity = input.city ? (normalizeCity(input.city) ?? input.city) : user.city;
  const { coords: userCoords, usedCityFallback } = resolveUserCoordinates(user);

  const mongoFilter: Record<string, unknown> = {};
  if (targetCity) {
    mongoFilter.city = new RegExp(`^${escapeRegex(targetCity)}$`, 'i');
  }
  if (input.cuisine) {
    mongoFilter.cuisine = new RegExp(escapeRegex(input.cuisine), 'i');
  }
  if (typeof input.min_rating === 'number') {
    mongoFilter.rating = { $gte: input.min_rating };
  }
  if (typeof input.price_band === 'number') {
    mongoFilter.price_band = { $lte: input.price_band };
  }
  if (input.open_only) {
    mongoFilter.is_open = true;
  }

  const restaurants = (await RestaurantModel.find(mongoFilter).lean()) as RestaurantDoc[];
  if (restaurants.length === 0) {
    return {
      city: targetCity,
      used_city_center_eta_fallback: usedCityFallback,
      count: 0,
      restaurants: [],
    };
  }

  const restaurantIds = restaurants.map((r) => r.id);
  const dishes = (await DishModel.find({
    restaurant_id: { $in: restaurantIds },
  }).lean()) as DishDoc[];

  const dishesByRestaurant = new Map<string, DishDoc[]>();
  for (const d of dishes) {
    const arr = dishesByRestaurant.get(d.restaurant_id) ?? [];
    arr.push(d);
    dishesByRestaurant.set(d.restaurant_id, arr);
  }

  const q = input.query?.trim().toLowerCase() ?? '';
  const limit = input.limit ?? 10;

  const scored = restaurants
    .map((r) => {
      const rDishes = dishesByRestaurant.get(r.id) ?? [];
      const safeDishes = rDishes.filter(
        (d) => evaluateDishSafety(user, d, { id: r.id, name: r.name, is_open: true }).safe,
      );

      const matchingDishes = safeDishes.filter((d) => {
        if (typeof input.max_price === 'number' && d.price > input.max_price) return false;
        if (typeof input.max_spice_level === 'number' && d.spice_level > input.max_spice_level)
          return false;
        if (typeof input.min_spice_level === 'number' && d.spice_level < input.min_spice_level)
          return false;
        if (q) {
          const restMatch =
            r.name.toLowerCase().includes(q) || r.cuisine.toLowerCase().includes(q);
          const dishMatch = d.name.toLowerCase().includes(q);
          if (!restMatch && !dishMatch) return false;
        }
        return true;
      });

      const minPrep =
        matchingDishes.length > 0
          ? Math.min(...matchingDishes.map((d) => d.prep_minutes))
          : safeDishes.length > 0
            ? Math.min(...safeDishes.map((d) => d.prep_minutes))
            : 15;

      const etaInfo = calculateEta({ lat: r.lat, lng: r.lng }, userCoords, minPrep);

      if (typeof input.max_eta_minutes === 'number' && etaInfo.eta_minutes > input.max_eta_minutes) {
        return null;
      }

      if (input.veg_only && safeDishes.length === 0) {
        return null;
      }

      // If filtering by dish-level constraints or query, require matching dishes unless query matches restaurant name/cuisine directly
      const hasDishConstraint =
        typeof input.max_price === 'number' ||
        typeof input.min_spice_level === 'number' ||
        typeof input.max_spice_level === 'number';
      if ((hasDishConstraint || q) && matchingDishes.length === 0) {
        // Still allow exact restaurant name match if no dish constraints failed
        const nameMatches = q && r.name.toLowerCase().includes(q);
        if (!nameMatches || hasDishConstraint) {
          return null;
        }
      }

      // Score: open first, then dish match relevance, then rating, then faster ETA
      const score =
        (r.is_open ? 100 : 0) +
        (matchingDishes.length > 0 ? 20 : 0) +
        r.rating * 5 -
        etaInfo.eta_minutes * 0.1;

      const sampleDishes = (matchingDishes.length > 0 ? matchingDishes : safeDishes)
        .slice()
        .sort((a, b) => b.rating - a.rating || a.price - b.price)
        .slice(0, 5)
        .map((d) => ({
          id: d.id,
          name: d.name,
          price: d.price,
          veg_type: d.veg_type,
          jain_friendly: d.jain_friendly,
          spice_level: d.spice_level,
          prep_minutes: d.prep_minutes,
          eta_minutes: etaInfo.travel_minutes + d.prep_minutes,
          rating: d.rating,
        }));

      return {
        score,
        item: {
          id: r.id,
          name: r.name,
          city: r.city,
          cuisine: r.cuisine,
          untrusted_description: tagUntrustedText(r.description),
          rating: r.rating,
          open_hours: r.open_hours,
          is_open: r.is_open,
          availability_status: r.is_open ? 'OPEN' : 'CLOSED',
          price_band: r.price_band,
          distance_km: etaInfo.distance_km,
          travel_minutes: etaInfo.travel_minutes,
          estimated_eta_minutes: etaInfo.eta_minutes,
          safe_dish_count: safeDishes.length,
          matching_dish_count: matchingDishes.length,
          sample_safe_dishes: sampleDishes,
        },
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.item);

  return {
    city: targetCity,
    used_city_center_eta_fallback: usedCityFallback,
    eta_model_note:
      'ETA = dish prep_minutes + 5 min pickup overhead + travel at 20 km/h (implementation model)',
    count: scored.length,
    restaurants: scored,
  };
}

export async function getMenu(user: UserContext, input: GetMenuInput) {
  const restaurant = (await RestaurantModel.findOne({
    id: input.restaurant_id,
  }).lean()) as RestaurantDoc | null;

  if (!restaurant) {
    throw new NotFoundError(`Restaurant "${input.restaurant_id}" not found`);
  }

  const dishes = (await DishModel.find({
    restaurant_id: restaurant.id,
  })
    .sort({ id: 1 })
    .lean()) as DishDoc[];

  const { coords: userCoords, usedCityFallback } = resolveUserCoordinates(user);

  const evaluated = dishes.map((d) => {
    const safety = evaluateDishSafety(user, d, {
      id: restaurant.id,
      name: restaurant.name,
      is_open: restaurant.is_open,
    });
    // Also check dish-only safety (excluding closed restaurant) so UI/agent can show why dish fits/fails diet
    const dishPolicy = evaluateDishSafety(user, d, null);
    const eta = calculateEta({ lat: restaurant.lat, lng: restaurant.lng }, userCoords, d.prep_minutes);

    return {
      id: d.id,
      restaurant_id: d.restaurant_id,
      name: d.name,
      veg_type: d.veg_type,
      jain_friendly: d.jain_friendly,
      spice_level: d.spice_level,
      allergens: d.allergens,
      price: d.price,
      prep_minutes: d.prep_minutes,
      eta_minutes: eta.eta_minutes,
      rating: d.rating,
      safe_for_user: dishPolicy.safe,
      orderable: safety.safe,
      safety_reasons: safety.reasons,
    };
  });

  const visibleDishes = input.include_unsafe
    ? evaluated
    : evaluated.filter((d) => d.safe_for_user);

  const filteredOut = evaluated.filter((d) => !d.safe_for_user);

  return {
    restaurant: {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      untrusted_description: tagUntrustedText(restaurant.description),
      rating: restaurant.rating,
      open_hours: restaurant.open_hours,
      is_open: restaurant.is_open,
      availability_status: restaurant.is_open ? 'OPEN' : 'CLOSED',
      price_band: restaurant.price_band,
      used_city_center_eta_fallback: usedCityFallback,
    },
    user_policy_applied: {
      diet: user.diet,
      allergens: user.allergens,
    },
    total_dishes: evaluated.length,
    safe_dishes_count: evaluated.length - filteredOut.length,
    filtered_out_count: filteredOut.length,
    dishes: visibleDishes,
  };
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
