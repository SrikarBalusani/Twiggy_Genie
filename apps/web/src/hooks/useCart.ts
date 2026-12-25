import { useCallback, useEffect, useState } from 'react';
import { commerceApi, type CartState, type OrderPreview, type OrderRecord } from '../services/api';

export function useCart(enabled: boolean) {
  const [cart, setCart] = useState<CartState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<OrderPreview | null>(null);

  const refreshCart = useCallback(async () => {
    if (!enabled) {
      setCart(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await commerceApi.getCart();
      setCart(res.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load cart');
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void refreshCart();
  }, [refreshCart]);

  const addItem = useCallback(
    async (dishId: string, quantity = 1, mode: 'add' | 'set' = 'add', replaceCart = false) => {
      setError(null);
      const res = await commerceApi.addToCart({
        dish_id: dishId,
        quantity,
        mode,
        replace_cart: replaceCart,
      });
      setCart(res.cart);
      setPreview(null);
      return res.cart;
    },
    [],
  );

  const clear = useCallback(async () => {
    setError(null);
    const res = await commerceApi.clearCart();
    setCart(res.cart);
    setPreview(null);
  }, []);

  const requestPreview = useCallback(async () => {
    setError(null);
    const res = await commerceApi.previewOrder();
    setPreview(res.preview);
    return res.preview;
  }, []);

  const confirmAndPlaceOrder = useCallback(
    async (confirmationId: string, highValueConfirmed: boolean): Promise<OrderRecord> => {
      setError(null);
      const res = await commerceApi.placeOrder({
        confirmation_id: confirmationId,
        high_value_confirmed: highValueConfirmed,
      });
      setPreview(null);
      await refreshCart();
      return res.order;
    },
    [refreshCart],
  );

  return {
    cart,
    loading,
    error,
    setError,
    preview,
    setPreview,
    refreshCart,
    addItem,
    clear,
    requestPreview,
    confirmAndPlaceOrder,
  };
}
