import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  AddToCartInputSchema,
  CancelOrderInputSchema,
  GetMenuInputSchema,
  PlaceOrderInputSchema,
  PreviewOrderInputSchema,
  SearchRestaurantsInputSchema,
  TrackOrderInputSchema,
  ViewCartInputSchema,
} from '@twiggy/shared';
import { addToCart, viewCart } from '../commerce/cart.service.js';
import { getMenu, searchRestaurants, type UserContext } from '../commerce/catalogue.service.js';
import { cancelOrder, placeOrder, previewOrder, trackOrder } from '../commerce/order.service.js';
import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

function okResult(data: unknown) {
  return {
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

function errorResult(err: unknown) {
  if (err instanceof AppError) {
    return {
      isError: true,
      content: [
        {
          type: 'text' as const,
          text: JSON.stringify(
            {
              error: {
                code: err.code,
                message: err.message,
                ...(err.details ? { details: err.details } : {}),
              },
            },
            null,
            2,
          ),
        },
      ],
    };
  }
  const message = err instanceof Error ? err.message : 'Unexpected tool error';
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({ error: { code: 'TOOL_ERROR', message } }, null, 2),
      },
    ],
  };
}

export function createTwiggyMcpServer(getUserContext: () => Promise<UserContext>): McpServer {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  });

  server.tool(
    'search_restaurants',
    'Search Twiggy restaurants by city, cuisine, dish keyword, price, rating, spice level, and delivery ETA. Automatically applies authenticated user diet and allergen safety filters.',
    SearchRestaurantsInputSchema.shape,
    async (args) => {
      try {
        const user = await getUserContext();
        const parsed = SearchRestaurantsInputSchema.parse(args);
        const result = await searchRestaurants(user, parsed);
        return okResult(result);
      } catch (err) {
        logger.warn('MCP search_restaurants error', { error: err instanceof Error ? err.message : String(err) });
        return errorResult(err);
      }
    },
  );

  server.tool(
    'get_menu',
    'Get a restaurant menu by restaurant_id (e.g. R001) with real dish IDs, prices, spice levels, allergens, and ETA evaluated against the authenticated user profile.',
    GetMenuInputSchema.shape,
    async (args) => {
      try {
        const user = await getUserContext();
        const parsed = GetMenuInputSchema.parse(args);
        const result = await getMenu(user, parsed);
        return okResult(result);
      } catch (err) {
        logger.warn('MCP get_menu error', { error: err instanceof Error ? err.message : String(err) });
        return errorResult(err);
      }
    },
  );

  server.tool(
    'add_to_cart',
    'Add or update a dish in the authenticated user cart (e.g. D0001). Enforces closed-restaurant, diet, Jain, and allergen guardrails in backend code before mutating.',
    AddToCartInputSchema.shape,
    async (args) => {
      try {
        const user = await getUserContext();
        const parsed = AddToCartInputSchema.parse(args);
        const cart = await addToCart(user, parsed);
        return okResult(cart);
      } catch (err) {
        logger.warn('MCP add_to_cart error', { error: err instanceof Error ? err.message : String(err) });
        return errorResult(err);
      }
    },
  );

  server.tool(
    'view_cart',
    'View the authenticated user current cart, server-calculated totals, and delivery ETA.',
    ViewCartInputSchema.shape,
    async () => {
      try {
        const user = await getUserContext();
        const cart = await viewCart(user);
        return okResult(cart);
      } catch (err) {
        logger.warn('MCP view_cart error', { error: err instanceof Error ? err.message : String(err) });
        return errorResult(err);
      }
    },
  );

  server.tool(
    'preview_order',
    'Validate the current cart, compute server-side subtotal/delivery fee/taxes/total and ETA, and issue a one-time opaque confirmation_id bound to this user and cart snapshot.',
    PreviewOrderInputSchema.shape,
    async () => {
      try {
        const user = await getUserContext();
        const preview = await previewOrder(user);
        return okResult(preview);
      } catch (err) {
        logger.warn('MCP preview_order error', { error: err instanceof Error ? err.message : String(err) });
        return errorResult(err);
      }
    },
  );

  server.tool(
    'place_order',
    'Place an order using a valid, unexpired, unused confirmation_id from preview_order after explicit user confirmation. Orders above ₹2,000 require high_value_confirmed=true after renewed explicit confirmation.',
    PlaceOrderInputSchema.shape,
    async (args) => {
      try {
        const user = await getUserContext();
        const parsed = PlaceOrderInputSchema.parse(args);
        const order = await placeOrder(user, parsed);
        return okResult(order);
      } catch (err) {
        logger.warn('MCP place_order error', { error: err instanceof Error ? err.message : String(err) });
        return errorResult(err);
      }
    },
  );

  server.tool(
    'track_order',
    'Track an order owned by the authenticated user and see its simulated lifecycle status (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED).',
    TrackOrderInputSchema.shape,
    async (args) => {
      try {
        const user = await getUserContext();
        const parsed = TrackOrderInputSchema.parse(args);
        const order = await trackOrder(user, parsed.order_id);
        return okResult(order);
      } catch (err) {
        logger.warn('MCP track_order error', { error: err instanceof Error ? err.message : String(err) });
        return errorResult(err);
      }
    },
  );

  server.tool(
    'cancel_order',
    'Cancel an order owned by the authenticated user if it is still in PLACED or ACCEPTED status.',
    CancelOrderInputSchema.shape,
    async (args) => {
      try {
        const user = await getUserContext();
        const parsed = CancelOrderInputSchema.parse(args);
        const order = await cancelOrder(user, parsed.order_id);
        return okResult(order);
      } catch (err) {
        logger.warn('MCP cancel_order error', { error: err instanceof Error ? err.message : String(err) });
        return errorResult(err);
      }
    },
  );

  return server;
}
