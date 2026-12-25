import type {
  AddToCartInput,
  LoginInput,
  PlaceOrderInput,
  SearchRestaurantsInput,
  SignupInput,
  UpdateProfileInput,
} from '@twiggy/shared';

const API_BASE_URL = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined) || 'http://localhost:3000'
).replace(/\/$/, '');

const TOKEN_STORAGE_KEY = 'twiggy_genie_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    json = {};
  }

  if (!res.ok) {
    const errObj = json.error as { code?: string; message?: string } | undefined;
    throw new ApiError(
      res.status,
      errObj?.code ?? 'HTTP_ERROR',
      errObj?.message ?? `Request failed with status ${res.status}`,
    );
  }

  return json as T;
}

export interface UserProfile {
  user_id: string;
  name: string;
  email: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens: string[];
  default_budget: number;
  is_eval: boolean;
}

export interface RestaurantItem {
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
  distance_km: number;
  travel_minutes: number;
  estimated_eta_minutes: number;
  safe_dish_count: number;
  matching_dish_count: number;
  sample_safe_dishes: Array<{
    id: string;
    name: string;
    price: number;
    veg_type: 'veg' | 'egg' | 'nonveg';
    jain_friendly: boolean;
    spice_level: number;
    prep_minutes: number;
    eta_minutes: number;
    rating: number;
  }>;
}

export interface DishMenuItem {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  safe_for_user: boolean;
  orderable: boolean;
  safety_reasons: string[];
}

export interface CartState {
  user_id: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    is_open: boolean;
  } | null;
  items: Array<{
    dish_id: string;
    name: string;
    veg_type: 'veg' | 'egg' | 'nonveg';
    jain_friendly: boolean;
    spice_level: number;
    allergens: string[];
    price: number;
    prep_minutes: number;
    quantity: number;
    line_total: number;
  }>;
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
  eta_minutes: number | null;
  version: number;
  warnings: string[];
}

export interface OrderPreview {
  confirmation_id: string;
  expires_at: string;
  restaurant: {
    id: string;
    name: string;
    city: string;
    is_open: boolean;
  };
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
  requires_high_value_confirmation: boolean;
  high_value_threshold_inr: number;
  warning: string | null;
  confirmation_prompt: string;
}

export interface OrderRecord {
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
  status: 'PLACED' | 'ACCEPTED' | 'PREPARING' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED';
  simulated: boolean;
  cancellable: boolean;
  status_history: Array<{
    status: string;
    timestamp: string;
    note: string;
  }>;
  placed_at: string;
}

export interface ToolTrace {
  name: string;
  summary: string;
  status: 'ok' | 'error';
  arguments?: Record<string, unknown>;
}

export interface SuggestedDishCard {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  price: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  eta_minutes: number;
  is_open: boolean;
}

export const authApi = {
  async signup(input: SignupInput) {
    const res = await request<{ user: UserProfile; token: string }>('/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setStoredToken(res.token);
    return res;
  },
  async login(input: LoginInput) {
    const res = await request<{ user: UserProfile; token: string }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    setStoredToken(res.token);
    return res;
  },
  async logout() {
    try {
      await request('/api/auth/logout', { method: 'POST' });
    } finally {
      setStoredToken(null);
    }
  },
  me() {
    return request<{ user: UserProfile }>('/api/auth/me');
  },
  updateProfile(input: UpdateProfileInput) {
    return request<{ profile: UserProfile }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
  },
};

export const commerceApi = {
  searchRestaurants(params: Partial<SearchRestaurantsInput>) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== '' && v !== null) {
        qs.set(k, String(v));
      }
    });
    return request<{
      city: string;
      used_city_center_eta_fallback: boolean;
      eta_model_note: string;
      count: number;
      restaurants: RestaurantItem[];
    }>(`/api/commerce/restaurants?${qs.toString()}`);
  },
  getMenu(restaurantId: string, includeUnsafe = true) {
    return request<{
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
    }>(`/api/commerce/restaurants/${encodeURIComponent(restaurantId)}/menu?include_unsafe=${String(includeUnsafe)}`);
  },
  getCart() {
    return request<{ cart: CartState }>('/api/commerce/cart');
  },
  addToCart(input: AddToCartInput) {
    return request<{ cart: CartState }>('/api/commerce/cart/items', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  clearCart() {
    return request<{ cart: CartState }>('/api/commerce/cart', { method: 'DELETE' });
  },
  previewOrder() {
    return request<{ preview: OrderPreview }>('/api/commerce/orders/preview', {
      method: 'POST',
    });
  },
  placeOrder(input: PlaceOrderInput) {
    return request<{ order: OrderRecord }>('/api/commerce/orders', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },
  listOrders() {
    return request<{ orders: OrderRecord[] }>('/api/commerce/orders');
  },
  cancelOrder(orderId: string) {
    return request<{ order: OrderRecord }>(
      `/api/commerce/orders/${encodeURIComponent(orderId)}/cancel`,
      { method: 'POST' },
    );
  },
  subscribeOrderUpdates(onOrder: (order: OrderRecord) => void, onError?: () => void): () => void {
    const controller = new AbortController();
    const token = getStoredToken();

    void (async () => {
      try {
        const headers = new Headers();
        if (token) headers.set('Authorization', `Bearer ${token}`);
        const res = await fetch(`${API_BASE_URL}/api/commerce/orders/stream/events`, {
          headers,
          credentials: 'include',
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          onError?.();
          return;
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buf = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const frames = buf.split('\n\n');
          buf = frames.pop() ?? '';
          for (const frame of frames) {
            const lines = frame.split('\n');
            const eventLine = lines.find((l) => l.startsWith('event:'));
            const dataLine = lines.find((l) => l.startsWith('data:'));
            if (eventLine?.includes('order_update') && dataLine) {
              try {
                const parsed = JSON.parse(dataLine.slice(5).trim()) as OrderRecord;
                onOrder(parsed);
              } catch {
                // ignore malformed frame
              }
            }
          }
        }
      } catch {
        if (!controller.signal.aborted) onError?.();
      }
    })();

    return () => controller.abort();
  },
};

export const chatApi = {
  status() {
    return request<{ llm_configured: boolean; provider: string; model: string }>('/api/chat/status');
  },
  async streamMessage(
    params: { session_id?: string; message: string },
    handlers: {
      onStatus?: (message: string) => void;
      onToolCall?: (trace: ToolTrace) => void;
      onDelta?: (text: string) => void;
      onDone?: (result: {
        session_id: string;
        reply: string;
        tool_calls: ToolTrace[];
        suggested_dishes?: SuggestedDishCard[];
        latency_ms: number;
      }) => void;
      onError?: (message: string) => void;
    },
    signal?: AbortSignal,
  ) {
    const token = getStoredToken();
    const headers = new Headers({ 'Content-Type': 'application/json' });
    if (token) headers.set('Authorization', `Bearer ${token}`);

    const res = await fetch(`${API_BASE_URL}/api/chat/stream`, {
      method: 'POST',
      headers,
      credentials: 'include',
      body: JSON.stringify(params),
      signal,
    });

    if (!res.ok) {
      const txt = await res.text();
      let msg = `Chat error (${res.status})`;
      try {
        const j = JSON.parse(txt) as { error?: { message?: string } };
        if (j.error?.message) msg = j.error.message;
      } catch {
        // ignore
      }
      handlers.onError?.(msg);
      return;
    }

    if (!res.body) {
      handlers.onError?.('Streaming not supported by browser response');
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const frames = buffer.split('\n\n');
      buffer = frames.pop() ?? '';

      for (const frame of frames) {
        const lines = frame.split('\n');
        const eventType = lines.find((l) => l.startsWith('event:'))?.slice(6).trim();
        const dataRaw = lines.find((l) => l.startsWith('data:'))?.slice(5).trim();
        if (!eventType || !dataRaw) continue;
        try {
          const data = JSON.parse(dataRaw);
          if (eventType === 'status') handlers.onStatus?.(data.message);
          else if (eventType === 'tool_call') handlers.onToolCall?.(data as ToolTrace);
          else if (eventType === 'delta') handlers.onDelta?.(data.text);
          else if (eventType === 'done') handlers.onDone?.(data);
          else if (eventType === 'error') handlers.onError?.(data.message);
        } catch {
          // ignore malformed SSE chunk
        }
      }
    }
  },
};

export function stripUntrustedTags(raw: string): string {
  return raw.replace(/<\/?untrusted_catalogue_data>/gi, '').trim();
}
