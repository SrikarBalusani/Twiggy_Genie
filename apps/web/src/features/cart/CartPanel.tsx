import { AlertTriangle, Clock, Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { CartState, OrderPreview, OrderRecord } from '../../services/api';

interface CartPanelProps {
  cart: CartState | null;
  loading: boolean;
  error: string | null;
  preview: OrderPreview | null;
  onUpdateQty: (dishId: string, newQty: number) => Promise<unknown>;
  onClear: () => Promise<unknown>;
  onRequestPreview: () => Promise<OrderPreview>;
  onDismissPreview: () => void;
  onPlaceOrder: (confirmationId: string, highValueConfirmed: boolean) => Promise<OrderRecord>;
  onOrderPlaced: (order: OrderRecord) => void;
}

export function CartPanel({
  cart,
  loading,
  error,
  preview,
  onUpdateQty,
  onClear,
  onRequestPreview,
  onDismissPreview,
  onPlaceOrder,
  onOrderPlaced,
}: CartPanelProps) {
  const previewDialogRef = useRef<HTMLDialogElement>(null);
  const previewTitleId = useId();
  const highValueCheckboxId = useId();

  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);

  useEffect(() => {
    const el = previewDialogRef.current;
    if (!el) return;
    if (preview && !el.open) {
      setHighValueAck(false);
      el.showModal();
    } else if (!preview && el.open) {
      el.close();
    }
  }, [preview]);

  const handlePreview = async () => {
    setLocalError(null);
    setBusy(true);
    try {
      await onRequestPreview();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPlace = async () => {
    if (!preview) return;
    setLocalError(null);
    setBusy(true);
    try {
      const order = await onPlaceOrder(
        preview.confirmation_id,
        preview.requires_high_value_confirmation ? highValueAck : false,
      );
      onOrderPlaced(order);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to place order');
    } finally {
      setBusy(false);
    }
  };

  const displayError = localError || error;

  return (
    <aside
      aria-label="Live Shopping Cart"
      className="flex h-full flex-col rounded-2xl border border-stone-200 bg-white shadow-sm"
    >
      <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-5 w-5 text-orange-600" aria-hidden="true" />
          <h2 className="text-base font-bold text-stone-900">Your Cart</h2>
          {cart && cart.item_count > 0 && (
            <span className="rounded-full bg-orange-100 px-2 py-0.5 text-xs font-semibold text-orange-800">
              {cart.item_count}
            </span>
          )}
        </div>

        {cart && cart.items.length > 0 && (
          <button
            type="button"
            onClick={() => void onClear()}
            className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-stone-500 hover:bg-stone-100 hover:text-red-600"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {displayError && (
          <div role="alert" className="mb-3 rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
            {displayError}
          </div>
        )}

        {loading && !cart ? (
          <p className="text-sm text-stone-500">Loading cart...</p>
        ) : !cart || cart.items.length === 0 ? (
          <div className="py-10 text-center">
            <ShoppingBag className="mx-auto mb-2 h-8 w-8 text-stone-300" aria-hidden="true" />
            <p className="text-sm font-medium text-stone-700">Your cart is empty</p>
            <p className="mt-1 text-xs text-stone-500">
              Ask Genie to add dishes or browse menus in Discover.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {cart.restaurant && (
              <div className="rounded-xl bg-stone-50 px-3.5 py-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-stone-900">
                    {cart.restaurant.name}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      cart.restaurant.is_open
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-red-100 text-red-800'
                    }`}
                  >
                    {cart.restaurant.is_open ? 'OPEN' : 'CLOSED'}
                  </span>
                </div>
                {cart.eta_minutes !== null && (
                  <p className="mt-1 flex items-center gap-1 text-xs text-stone-600">
                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                    Est. delivery in {cart.eta_minutes} mins
                  </p>
                )}
              </div>
            )}

            {cart.warnings.length > 0 && (
              <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                {cart.warnings.map((w, i) => (
                  <p key={i}>{w}</p>
                ))}
              </div>
            )}

            <ul className="divide-y divide-stone-100">
              {cart.items.map((item) => (
                <li key={item.dish_id} className="flex items-start justify-between gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-stone-900">{item.name}</p>
                    <p className="text-xs text-stone-500">
                      ₹{item.price} each · {item.veg_type}
                      {item.jain_friendly ? ' · Jain' : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center rounded-lg border border-stone-200 bg-stone-50">
                      <button
                        type="button"
                        aria-label={`Decrease quantity of ${item.name}`}
                        onClick={() => void onUpdateQty(item.dish_id, item.quantity - 1)}
                        className="p-1.5 text-stone-600 hover:text-stone-900"
                      >
                        <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                      <span className="min-w-[1.5rem] text-center text-xs font-semibold text-stone-900">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase quantity of ${item.name}`}
                        onClick={() => void onUpdateQty(item.dish_id, item.quantity + 1)}
                        className="p-1.5 text-stone-600 hover:text-stone-900"
                      >
                        <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    <span className="w-14 text-right text-sm font-semibold text-stone-900">
                      ₹{item.line_total}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {cart && cart.items.length > 0 && (
        <div className="border-t border-stone-200 bg-stone-50/60 p-5">
          <dl className="space-y-1.5 text-xs text-stone-600">
            <div className="flex justify-between">
              <dt>Item subtotal</dt>
              <dd>₹{cart.subtotal}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Delivery fee</dt>
              <dd>{cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}</dd>
            </div>
            <div className="flex justify-between">
              <dt>Taxes (5% GST)</dt>
              <dd>₹{cart.taxes}</dd>
            </div>
            <div className="flex justify-between border-t border-stone-200 pt-2 text-sm font-bold text-stone-900">
              <dt>Total</dt>
              <dd>₹{cart.total}</dd>
            </div>
          </dl>

          <button
            type="button"
            disabled={busy || cart.warnings.length > 0}
            onClick={() => void handlePreview()}
            className="mt-4 w-full rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Preparing preview...' : 'Review & Preview Order'}
          </button>
        </div>
      )}

      <dialog
        ref={previewDialogRef}
        aria-labelledby={previewTitleId}
        onCancel={(e) => {
          e.preventDefault();
          onDismissPreview();
        }}
        className="m-auto w-full max-w-md rounded-2xl border border-stone-200 bg-white p-0 shadow-2xl"
      >
        {preview && (
          <div>
            <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
              <h1 id={previewTitleId} className="text-lg font-bold text-stone-900">
                Confirm Your Order
              </h1>
              <button
                type="button"
                onClick={onDismissPreview}
                aria-label="Close order preview"
                className="rounded-lg p-1.5 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 p-6">
              {localError && (
                <div role="alert" className="rounded-xl bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
                  {localError}
                </div>
              )}

              <div className="rounded-xl bg-stone-50 p-3.5 text-xs text-stone-700">
                <p className="font-semibold text-stone-900">{preview.restaurant.name}</p>
                <p className="mt-0.5">Deliver to: {preview.delivery_address}</p>
                <p className="mt-0.5">Estimated ETA: {preview.eta_minutes} minutes</p>
              </div>

              <ul className="divide-y divide-stone-100 text-sm">
                {preview.items.map((item) => (
                  <li key={item.dish_id} className="flex justify-between py-2">
                    <span>
                      {item.quantity} × {item.name}
                    </span>
                    <span className="font-medium">₹{item.line_total}</span>
                  </li>
                ))}
              </ul>

              <dl className="space-y-1 border-t border-stone-200 pt-3 text-xs text-stone-600">
                <div className="flex justify-between">
                  <dt>Subtotal</dt>
                  <dd>₹{preview.subtotal}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Delivery fee</dt>
                  <dd>{preview.delivery_fee === 0 ? 'FREE' : `₹${preview.delivery_fee}`}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Taxes (5% GST)</dt>
                  <dd>₹{preview.taxes}</dd>
                </div>
                <div className="flex justify-between pt-1.5 text-base font-bold text-stone-900">
                  <dt>To Pay</dt>
                  <dd>₹{preview.total}</dd>
                </div>
              </dl>

              {preview.requires_high_value_confirmation && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
                    <div>
                      <p className="font-semibold">
                        High-value order confirmation required (&gt; ₹{preview.high_value_threshold_inr})
                      </p>
                      <p className="mt-1">
                        This order totals ₹{preview.total}. Please check below to explicitly confirm.
                      </p>
                      <label htmlFor={highValueCheckboxId} className="mt-2.5 flex items-center gap-2 font-medium">
                        <input
                          id={highValueCheckboxId}
                          type="checkbox"
                          checked={highValueAck}
                          onChange={(e) => setHighValueAck(e.target.checked)}
                          className="h-4 w-4 rounded border-amber-400 text-orange-600"
                        />
                        Yes, I confirm placing this ₹{preview.total} order
                      </label>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onDismissPreview}
                  className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700 hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    busy || (preview.requires_high_value_confirmation && !highValueAck)
                  }
                  onClick={() => void handleConfirmPlace()}
                  className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {busy ? 'Placing order...' : `Confirm & Pay ₹${preview.total}`}
                </button>
              </div>
            </div>
          </div>
        )}
      </dialog>
    </aside>
  );
}
