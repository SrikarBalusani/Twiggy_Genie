import { useCallback, useEffect, useState } from 'react';
import { commerceApi, type OrderRecord } from '../services/api';

export function useOrders(enabled: boolean) {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshOrders = useCallback(async () => {
    if (!enabled) {
      setOrders([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await commerceApi.listOrders();
      setOrders(res.orders);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load orders');
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useEffect(() => {
    void refreshOrders();
  }, [refreshOrders]);

  useEffect(() => {
    if (!enabled) return;
    const unsubscribe = commerceApi.subscribeOrderUpdates((updatedOrder) => {
      setOrders((prev) => {
        const idx = prev.findIndex((o) => o.order_id === updatedOrder.order_id);
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = updatedOrder;
          return copy;
        }
        return [updatedOrder, ...prev];
      });
    });
    return unsubscribe;
  }, [enabled]);

  const cancel = useCallback(async (orderId: string) => {
    const res = await commerceApi.cancelOrder(orderId);
    setOrders((prev) => prev.map((o) => (o.order_id === orderId ? res.order : o)));
    return res.order;
  }, []);

  return {
    orders,
    loading,
    error,
    refreshOrders,
    cancel,
  };
}
