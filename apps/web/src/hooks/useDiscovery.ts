import { useCallback, useState } from 'react';
import type { SearchRestaurantsInput } from '@twiggy/shared';
import { commerceApi, type DishMenuItem, type RestaurantItem } from '../services/api';

export function useDiscovery() {
  const [restaurants, setRestaurants] = useState<RestaurantItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [etaNote, setEtaNote] = useState<string>('');

  const [selectedMenu, setSelectedMenu] = useState<{
    restaurant: {
      id: string;
      name: string;
      city: string;
      cuisine: string;
      untrusted_description: string;
      rating: number;
      open_hours: string;
      is_open: boolean;
      availability_status: 'OPEN' | 'CLOSED';
      price_band: number;
    };
    dishes: DishMenuItem[];
    safe_dishes_count: number;
    filtered_out_count: number;
  } | null>(null);
  const [menuLoading, setMenuLoading] = useState(false);

  const search = useCallback(async (filters: Partial<SearchRestaurantsInput>) => {
    setLoading(true);
    setError(null);
    try {
      const res = await commerceApi.searchRestaurants(filters);
      setRestaurants(res.restaurants);
      setEtaNote(res.eta_model_note);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to search restaurants');
    } finally {
      setLoading(false);
    }
  }, []);

  const openMenu = useCallback(async (restaurantId: string) => {
    setMenuLoading(true);
    setError(null);
    try {
      const res = await commerceApi.getMenu(restaurantId, true);
      setSelectedMenu(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load menu');
    } finally {
      setMenuLoading(false);
    }
  }, []);

  const closeMenu = useCallback(() => {
    setSelectedMenu(null);
  }, []);

  return {
    restaurants,
    loading,
    error,
    etaNote,
    search,
    selectedMenu,
    menuLoading,
    openMenu,
    closeMenu,
  };
}
