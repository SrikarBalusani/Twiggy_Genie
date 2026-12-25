import { Router } from 'express';
import {
  AddToCartInputSchema,
  GetMenuInputSchema,
  PlaceOrderInputSchema,
  SearchRestaurantsInputSchema,
} from '@twiggy/shared';
import { addToCart, clearCart, viewCart } from '../../commerce/cart.service.js';
import { getMenu, searchRestaurants } from '../../commerce/catalogue.service.js';
import {
  cancelOrder,
  listUserOrders,
  orderEvents,
  placeOrder,
  previewOrder,
  trackOrder,
} from '../../commerce/order.service.js';
import { authenticateRequest, type AuthenticatedRequest } from '../../middleware/auth.js';

export const commerceRouter = Router();

commerceRouter.use(authenticateRequest);

commerceRouter.get('/restaurants', async (req: AuthenticatedRequest, res, next) => {
  try {
    const q = req.query;
    const input = SearchRestaurantsInputSchema.parse({
      city: typeof q.city === 'string' ? q.city : undefined,
      query: typeof q.query === 'string' ? q.query : undefined,
      cuisine: typeof q.cuisine === 'string' ? q.cuisine : undefined,
      veg_only: q.veg_only === 'true' ? true : undefined,
      max_price: q.max_price ? Number(q.max_price) : undefined,
      price_band: q.price_band ? Number(q.price_band) : undefined,
      min_rating: q.min_rating ? Number(q.min_rating) : undefined,
      max_eta_minutes: q.max_eta_minutes ? Number(q.max_eta_minutes) : undefined,
      min_spice_level: q.min_spice_level ? Number(q.min_spice_level) : undefined,
      max_spice_level: q.max_spice_level ? Number(q.max_spice_level) : undefined,
      open_only: q.open_only === 'true',
      limit: q.limit ? Number(q.limit) : 20,
    });
    const result = await searchRestaurants(req.user!, input);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/restaurants/:id/menu', async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = GetMenuInputSchema.parse({
      restaurant_id: req.params.id,
      include_unsafe: req.query.include_unsafe === 'true',
    });
    const result = await getMenu(req.user!, input);
    res.json(result);
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/cart', async (req: AuthenticatedRequest, res, next) => {
  try {
    const cart = await viewCart(req.user!);
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/cart/items', async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = AddToCartInputSchema.parse(req.body);
    const cart = await addToCart(req.user!, input);
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});

commerceRouter.delete('/cart', async (req: AuthenticatedRequest, res, next) => {
  try {
    const cart = await clearCart(req.user!);
    res.json({ cart });
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders/preview', async (req: AuthenticatedRequest, res, next) => {
  try {
    const preview = await previewOrder(req.user!);
    res.json({ preview });
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders', async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = PlaceOrderInputSchema.parse(req.body);
    const order = await placeOrder(req.user!, input);
    res.status(201).json({ order });
  } catch (err) {
    next(err);
  }
});

commerceRouter.get('/orders', async (req: AuthenticatedRequest, res, next) => {
  try {
    const orders = await listUserOrders(req.user!);
    res.json({ orders });
  } catch (err) {
    next(err);
  }
});

// G3: Live order status push over SSE (scoped strictly to authenticated user's orders)
commerceRouter.get('/orders/stream/events', (req: AuthenticatedRequest, res) => {
  const userId = req.user!.user_id;
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const onUpdate = (order: { user_id: string }) => {
    if (order.user_id !== userId) return;
    res.write(`event: order_update\ndata: ${JSON.stringify(order)}\n\n`);
  };

  orderEvents.on('order_update', onUpdate);
  const heartbeat = setInterval(() => {
    res.write(': ping\n\n');
  }, 20_000);

  req.on('close', () => {
    clearInterval(heartbeat);
    orderEvents.off('order_update', onUpdate);
  });
});

commerceRouter.get('/orders/:orderId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const order = await trackOrder(req.user!, String(req.params.orderId));
    res.json({ order });
  } catch (err) {
    next(err);
  }
});

commerceRouter.post('/orders/:orderId/cancel', async (req: AuthenticatedRequest, res, next) => {
  try {
    const order = await cancelOrder(req.user!, String(req.params.orderId));
    res.json({ order });
  } catch (err) {
    next(err);
  }
});
