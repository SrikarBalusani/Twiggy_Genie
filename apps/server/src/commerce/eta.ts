import {
  CITY_COORDINATES,
  DELIVERY_PICKUP_OVERHEAD_MINUTES,
  DELIVERY_SPEED_KM_PER_HOUR,
  normalizeCity,
} from '@twiggy/shared';

export interface Coordinates {
  lat: number;
  lng: number;
}

export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h = sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function resolveUserCoordinates(user: {
  city: string;
  lat?: number | null;
  lng?: number | null;
}): { coords: Coordinates; usedCityFallback: boolean } {
  if (
    typeof user.lat === 'number' &&
    typeof user.lng === 'number' &&
    Number.isFinite(user.lat) &&
    Number.isFinite(user.lng)
  ) {
    return { coords: { lat: user.lat, lng: user.lng }, usedCityFallback: false };
  }
  const city = normalizeCity(user.city) ?? 'Bengaluru';
  return { coords: CITY_COORDINATES[city], usedCityFallback: true };
}

/**
 * Deterministic delivery ETA model (implementation assumption, not an official rule):
 * travel_minutes = 5 min dispatch/pickup overhead + round((distance_km / 20 km/h) * 60)
 * eta_minutes = prep_minutes + travel_minutes
 */
export function calculateEta(
  restaurantCoords: Coordinates,
  userCoords: Coordinates,
  prepMinutes: number,
): {
  distance_km: number;
  travel_minutes: number;
  prep_minutes: number;
  eta_minutes: number;
} {
  const distanceKm = haversineDistanceKm(restaurantCoords, userCoords);
  const travelMinutes =
    DELIVERY_PICKUP_OVERHEAD_MINUTES +
    Math.round((distanceKm / DELIVERY_SPEED_KM_PER_HOUR) * 60);
  return {
    distance_km: Math.round(distanceKm * 100) / 100,
    travel_minutes: travelMinutes,
    prep_minutes: prepMinutes,
    eta_minutes: prepMinutes + travelMinutes,
  };
}
