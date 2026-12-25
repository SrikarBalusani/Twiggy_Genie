import { ORDER_SIMULATOR_SEQUENCE } from '@twiggy/shared';
import { CheckCircle2, Clock, PackageCheck, RefreshCw, XCircle } from 'lucide-react';
import { useState } from 'react';
import type { OrderRecord } from '../../services/api';

interface OrdersViewProps {
  orders: OrderRecord[];
  loading: boolean;
  error: string | null;
  onRefresh: () => Promise<void>;
  onCancel: (orderId: string) => Promise<unknown>;
}

export function OrdersView({
  orders,
  loading,
  error,
  onRefresh,
  onCancel,
}: OrdersViewProps) {
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const handleCancel = async (orderId: string) => {
    setCancelError(null);
    setCancellingId(orderId);
    try {
      await onCancel(orderId);
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : 'Could not cancel order');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <section aria-label="Order History and Live Tracking" className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-bold text-stone-900">Your Orders</h2>
          <p className="text-xs text-stone-500">
            Live order statuses are driven by the backend simulator (not real courier GPS).
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefresh()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {(error || cancelError) && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-800">
          {cancelError || error}
        </div>
      )}

      {orders.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-10 text-center">
          <PackageCheck className="mx-auto mb-2 h-8 w-8 text-stone-300" aria-hidden="true" />
          <p className="text-sm font-medium text-stone-700">No orders placed yet</p>
          <p className="mt-1 text-xs text-stone-500">
            Preview and confirm an order in Genie chat or your cart to track it here.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const currentIdx = ORDER_SIMULATOR_SEQUENCE.indexOf(order.status);
            const isCancelled = order.status === 'CANCELLED';

            return (
              <article
                key={order.order_id}
                className="rounded-2xl border border-stone-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-base font-bold text-stone-900">
                        {order.restaurant_name}
                      </h3>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                          isCancelled
                            ? 'bg-red-100 text-red-800'
                            : order.status === 'DELIVERED'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-orange-100 text-orange-800'
                        }`}
                      >
                        {order.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-stone-500">
                      <code>{order.order_id}</code> · {order.delivery_address} · ETA {order.eta_minutes} mins (simulated)
                    </p>
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="text-base font-bold text-stone-900">₹{order.total}</span>
                    {order.cancellable && (
                      <button
                        type="button"
                        disabled={cancellingId === order.order_id}
                        onClick={() => void handleCancel(order.order_id)}
                        className="rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                      >
                        {cancellingId === order.order_id ? 'Cancelling...' : 'Cancel Order'}
                      </button>
                    )}
                  </div>
                </div>

                {!isCancelled ? (
                  <ol className="mt-4 grid grid-cols-5 gap-2" aria-label="Order progress">
                    {ORDER_SIMULATOR_SEQUENCE.map((step, idx) => {
                      const done = idx <= currentIdx;
                      return (
                        <li key={step} className="flex flex-col gap-1">
                          <div
                            className={`h-1.5 rounded-full ${
                              done ? 'bg-emerald-600' : 'bg-stone-200'
                            }`}
                          />
                          <span
                            className={`flex items-center gap-1 text-[10px] font-medium ${
                              done ? 'text-emerald-800' : 'text-stone-400'
                            }`}
                          >
                            {done ? (
                              <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                            ) : (
                              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            )}
                            <span className="truncate">{step.replace(/_/g, ' ')}</span>
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                ) : (
                  <p className="mt-3 inline-flex items-center gap-1.5 text-xs font-medium text-red-700">
                    <XCircle className="h-4 w-4" aria-hidden="true" />
                    Order was cancelled.
                  </p>
                )}

                <ul className="mt-4 flex flex-wrap gap-2 text-xs text-stone-600">
                  {order.items.map((it) => (
                    <li
                      key={it.dish_id}
                      className="rounded-lg bg-stone-50 px-2.5 py-1"
                    >
                      {it.quantity} × {it.name} (₹{it.line_total})
                    </li>
                  ))}
                </ul>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
