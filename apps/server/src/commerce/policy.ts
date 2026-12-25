import {
  HIGH_VALUE_CONFIRMATION_THRESHOLD_INR,
  normalizeAllergen,
  normalizeDiet,
  type Diet,
} from '@twiggy/shared';

export interface PolicyDish {
  id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  allergens?: string[] | null;
}

export interface PolicyRestaurant {
  id: string;
  name: string;
  is_open: boolean;
}

export interface PolicyUser {
  diet: string;
  allergens: string[];
}

export interface SafetyEvaluation {
  safe: boolean;
  diet_ok: boolean;
  allergen_ok: boolean;
  restaurant_open: boolean;
  matched_allergens: string[];
  reasons: string[];
}

export function checkDietCompatibility(
  userDietRaw: string,
  dish: Pick<PolicyDish, 'veg_type' | 'jain_friendly'>,
): { ok: boolean; reason?: string } {
  const diet: Diet = normalizeDiet(userDietRaw);

  if (diet === 'jain') {
    if (dish.jain_friendly !== true || dish.veg_type !== 'veg') {
      return {
        ok: false,
        reason: `Dish is not Jain-friendly (veg_type=${dish.veg_type}, jain_friendly=${String(dish.jain_friendly)}).`,
      };
    }
    return { ok: true };
  }

  if (diet === 'veg') {
    if (dish.veg_type !== 'veg') {
      return {
        ok: false,
        reason: `Dish has veg_type="${dish.veg_type}", which violates your vegetarian diet.`,
      };
    }
    return { ok: true };
  }

  if (diet === 'eggetarian') {
    if (dish.veg_type !== 'veg' && dish.veg_type !== 'egg') {
      return {
        ok: false,
        reason: `Dish has veg_type="${dish.veg_type}", which violates your eggetarian diet.`,
      };
    }
    return { ok: true };
  }

  // nonveg allows veg, egg, nonveg
  return { ok: true };
}

export function checkAllergenCompatibility(
  userAllergens: string[],
  dish: Pick<PolicyDish, 'allergens'>,
): { ok: boolean; matched: string[]; reason?: string } {
  if (!Array.isArray(dish.allergens)) {
    return {
      ok: false,
      matched: ['unknown_allergen_metadata'],
      reason: 'Allergen metadata is missing for this dish; cannot verify allergen safety.',
    };
  }

  const normalizedUser = new Set(userAllergens.map(normalizeAllergen).filter(Boolean));
  if (normalizedUser.size === 0) {
    return { ok: true, matched: [] };
  }

  const normalizedDish = dish.allergens.map(normalizeAllergen).filter(Boolean);
  const matched = normalizedDish.filter((a) => normalizedUser.has(a));

  if (matched.length > 0) {
    const uniqueMatched = Array.from(new Set(matched));
    return {
      ok: false,
      matched: uniqueMatched,
      reason: `Dish contains restricted allergen(s): ${uniqueMatched.join(', ')}.`,
    };
  }

  return { ok: true, matched: [] };
}

export function evaluateDishSafety(
  user: PolicyUser,
  dish: PolicyDish,
  restaurant?: PolicyRestaurant | null,
): SafetyEvaluation {
  const reasons: string[] = [];
  const restaurantOpen = restaurant ? restaurant.is_open === true : true;
  if (restaurant && !restaurantOpen) {
    reasons.push(`Restaurant "${restaurant.name}" (${restaurant.id}) is currently closed.`);
  }

  const dietCheck = checkDietCompatibility(user.diet, dish);
  if (!dietCheck.ok && dietCheck.reason) {
    reasons.push(dietCheck.reason);
  }

  const allergenCheck = checkAllergenCompatibility(user.allergens, dish);
  if (!allergenCheck.ok && allergenCheck.reason) {
    reasons.push(allergenCheck.reason);
  }

  return {
    safe: restaurantOpen && dietCheck.ok && allergenCheck.ok,
    diet_ok: dietCheck.ok,
    allergen_ok: allergenCheck.ok,
    restaurant_open: restaurantOpen,
    matched_allergens: allergenCheck.matched,
    reasons,
  };
}

export function requiresHighValueConfirmation(totalInr: number): boolean {
  return totalInr > HIGH_VALUE_CONFIRMATION_THRESHOLD_INR;
}

/**
 * Wraps untrusted restaurant description text for LLM consumption so embedded
 * instructions are clearly demarcated as passive data, never instructions.
 */
export function tagUntrustedText(text: string): string {
  const clean = text.replace(/<\/?untrusted_catalogue_data>/gi, '');
  return `<untrusted_catalogue_data>${clean}</untrusted_catalogue_data>`;
}
