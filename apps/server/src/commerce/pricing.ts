import {
  FREE_DELIVERY_THRESHOLD_INR,
  GST_RATE,
  STANDARD_DELIVERY_FEE_INR,
} from '@twiggy/shared';

export interface PricedItemInput {
  price: number;
  quantity: number;
}

export interface CartPricing {
  subtotal: number;
  delivery_fee: number;
  taxes: number;
  total: number;
}

export function calculateCartPricing(items: PricedItemInput[]): CartPricing {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  if (subtotal <= 0) {
    return {
      subtotal: 0,
      delivery_fee: 0,
      taxes: 0,
      total: 0,
    };
  }
  const delivery_fee = subtotal >= FREE_DELIVERY_THRESHOLD_INR ? 0 : STANDARD_DELIVERY_FEE_INR;
  const taxes = Math.round(subtotal * GST_RATE);
  const total = subtotal + delivery_fee + taxes;
  return {
    subtotal,
    delivery_fee,
    taxes,
    total,
  };
}
