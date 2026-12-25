import { CITIES, type SearchRestaurantsInput } from '@twiggy/shared';
import { Clock, Flame, MapPin, Plus, Search, ShieldAlert, Star, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { stripUntrustedTags, type DishMenuItem, type RestaurantItem } from '../../services/api';

interface DiscoveryViewProps {
  defaultCity: string;
  restaurants: RestaurantItem[];
  loading: boolean;
  error: string | null;
  etaNote: string;
  selectedMenu: {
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
  } | null;
  menuLoading: boolean;
  onSearch: (filters: Partial<SearchRestaurantsInput>) => Promise<void>;
  onOpenMenu: (restaurantId: string) => Promise<void>;
  onCloseMenu: () => void;
  onAddToCart: (dishId: string) => Promise<unknown>;
}

const CUISINES = [
  '',
  'South Indian',
  'North Indian',
  'Chinese',
  'Biryani',
  'Street Food',
  'Desserts',
  'Healthy',
  'Seafood',
];

export function DiscoveryView({
  defaultCity,
  restaurants,
  loading,
  error,
  etaNote,
  selectedMenu,
  menuLoading,
  onSearch,
  onOpenMenu,
  onCloseMenu,
  onAddToCart,
}: DiscoveryViewProps) {
  const [city, setCity] = useState(defaultCity);
  const [query, setQuery] = useState('');
  const [cuisine, setCuisine] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [maxEta, setMaxEta] = useState('');
  const [openOnly, setOpenOnly] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [addingId, setAddingId] = useState<string | null>(null);

  const searchId = useId();
  const menuDialogRef = useRef<HTMLDialogElement>(null);
  const menuTitleId = useId();

  useEffect(() => {
    setCity(defaultCity);
    void onSearch({ city: defaultCity, limit: 20 });
  }, [defaultCity, onSearch]);

  useEffect(() => {
    const el = menuDialogRef.current;
    if (!el) return;
    if (selectedMenu && !el.open) {
      setActionError(null);
      el.showModal();
    } else if (!selectedMenu && el.open) {
      el.close();
    }
  }, [selectedMenu]);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    void onSearch({
      city,
      query: query.trim() || undefined,
      cuisine: cuisine || undefined,
      max_price: maxPrice ? Number(maxPrice) : undefined,
      max_eta_minutes: maxEta ? Number(maxEta) : undefined,
      open_only: openOnly,
      limit: 20,
    });
  };

  const handleAddDish = async (dishId: string) => {
    setActionError(null);
    setAddingId(dishId);
    try {
      await onAddToCart(dishId);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not add dish');
    } finally {
      setAddingId(null);
    }
  };

  return (
    <section aria-label="Discover Restaurants" className="space-y-5">
      <search>
        <form
          onSubmit={handleSearch}
          className="grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:grid-cols-2 lg:grid-cols-6"
        >
          <div className="lg:col-span-2">
            <label htmlFor={`${searchId}-q`} className="mb-1 block text-xs font-medium text-stone-600">
              Search dish or restaurant
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-stone-400" aria-hidden="true" />
              <input
                id={`${searchId}-q`}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Dosa, Paneer, Biryani..."
                className="w-full rounded-xl border border-stone-300 py-2 pl-9 pr-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor={`${searchId}-city`} className="mb-1 block text-xs font-medium text-stone-600">
              City
            </label>
            <select
              id={`${searchId}-city`}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={`${searchId}-cuisine`} className="mb-1 block text-xs font-medium text-stone-600">
              Cuisine
            </label>
            <select
              id={`${searchId}-cuisine`}
              value={cuisine}
              onChange={(e) => setCuisine(e.target.value)}
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm"
            >
              <option value="">All Cuisines</option>
              {CUISINES.filter(Boolean).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={`${searchId}-price`} className="mb-1 block text-xs font-medium text-stone-600">
              Max Dish Price (₹)
            </label>
            <input
              id={`${searchId}-price`}
              type="number"
              min={50}
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="e.g. 300"
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            />
          </div>

          <div className="flex flex-col justify-end gap-2">
            <label className="flex items-center gap-2 text-xs font-medium text-stone-700">
              <input
                type="checkbox"
                checked={openOnly}
                onChange={(e) => setOpenOnly(e.target.checked)}
                className="h-4 w-4 rounded border-stone-300 text-orange-600"
              />
              Open only
            </label>
            <button
              type="submit"
              disabled={loading}
              className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
            >
              {loading ? 'Searching...' : 'Apply Filters'}
            </button>
          </div>
        </form>
      </search>

      {etaNote && <p className="text-xs text-stone-500">{etaNote}</p>}

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {!loading && restaurants.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center">
          <p className="text-sm font-medium text-stone-700">
            No matching restaurants found for your filters and dietary safety profile.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {restaurants.map((r) => (
            <article
              key={r.id}
              className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 shadow-sm transition hover:border-orange-200"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-stone-900">{r.name}</h3>
                    <p className="text-xs text-stone-500">
                      {r.cuisine} · {r.city} · {'₹'.repeat(r.price_band)}
                    </p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      r.is_open
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {r.is_open ? 'OPEN' : 'CLOSED'}
                  </span>
                </div>

                <p className="mt-2 line-clamp-2 text-xs text-stone-600">
                  {stripUntrustedTags(r.untrusted_description)}
                </p>

                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-stone-700">
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" aria-hidden="true" />
                    {r.rating}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3.5 w-3.5 text-stone-500" aria-hidden="true" />
                    {r.estimated_eta_minutes} mins
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5 text-stone-500" aria-hidden="true" />
                    {r.distance_km} km
                  </span>
                  <span className="rounded-md bg-stone-100 px-2 py-0.5 font-medium text-stone-700">
                    {r.safe_dish_count} safe dish(es)
                  </span>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-stone-100 pt-3">
                <span className="text-[11px] text-stone-400">
                  ID: {r.id} · {r.open_hours}
                </span>
                <button
                  type="button"
                  onClick={() => void onOpenMenu(r.id)}
                  disabled={menuLoading}
                  className="rounded-xl bg-orange-50 px-3.5 py-1.5 text-xs font-semibold text-orange-700 hover:bg-orange-100"
                >
                  View Menu
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      <dialog
        ref={menuDialogRef}
        aria-labelledby={menuTitleId}
        onCancel={(e) => {
          e.preventDefault();
          onCloseMenu();
        }}
        className="m-auto max-h-[85vh] w-full max-w-2xl overflow-hidden rounded-2xl border border-stone-200 bg-white p-0 shadow-2xl"
      >
        {selectedMenu && (
          <div className="flex max-h-[85vh] flex-col">
            <div className="flex items-start justify-between border-b border-stone-200 px-6 py-4">
              <div>
                <div className="flex items-center gap-2">
                  <h1 id={menuTitleId} className="text-lg font-bold text-stone-900">
                    {selectedMenu.restaurant.name}
                  </h1>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      selectedMenu.restaurant.is_open
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {selectedMenu.restaurant.is_open ? 'OPEN' : 'CLOSED'}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-stone-500">
                  {selectedMenu.restaurant.cuisine} · {selectedMenu.safe_dishes_count} safe /{' '}
                  {selectedMenu.dishes.length} total dishes
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseMenu}
                aria-label="Close restaurant menu"
                className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {actionError && (
              <div role="alert" className="border-b border-red-200 bg-red-50 px-6 py-2.5 text-xs text-red-800">
                {actionError}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-6">
              <ul className="divide-y divide-stone-100">
                {selectedMenu.dishes.map((d) => (
                  <li key={d.id} className="flex items-center justify-between gap-4 py-3.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-stone-900">{d.name}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                            d.veg_type === 'veg'
                              ? 'bg-emerald-100 text-emerald-800'
                              : d.veg_type === 'egg'
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-rose-100 text-rose-800'
                          }`}
                        >
                          {d.veg_type}
                        </span>
                        {d.jain_friendly && (
                          <span className="rounded bg-lime-100 px-1.5 py-0.5 text-[10px] font-semibold text-lime-800">
                            Jain
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-stone-500">
                        <span className="font-semibold text-stone-800">₹{d.price}</span>
                        <span>ETA ~{d.eta_minutes}m</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Flame className="h-3 w-3 text-orange-500" aria-hidden="true" />
                          Spice {d.spice_level}/5
                        </span>
                        {d.allergens.length > 0 && (
                          <span>Allergens: {d.allergens.join(', ')}</span>
                        )}
                      </div>

                      {!d.orderable && d.safety_reasons.length > 0 && (
                        <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-red-700">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          {d.safety_reasons.join(' ')}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      disabled={!d.orderable || addingId === d.id}
                      onClick={() => void handleAddDish(d.id)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-stone-200 disabled:text-stone-500"
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      {addingId === d.id ? 'Adding...' : 'Add'}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}
