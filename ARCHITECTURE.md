# Twiggy Genie — Architecture

## System Overview

Twiggy Genie is structured as a TypeScript monorepo with three workspaces:

- `packages/shared` (`@twiggy/shared`): Single source of truth for Zod validation schemas, constants (cities, diets, allergen normalization aliases, pricing/ETA parameters, order status transitions), and shared TypeScript types.
- `apps/server` (`@twiggy/server`): Express HTTP application hosting:
  1. REST API (`/api/auth/*`, `/api/profile`, `/api/eval/token`, `/api/commerce/*`, `/api/chat/*`)
  2. Remote Streamable HTTP MCP server (`/mcp`) built with `@modelcontextprotocol/sdk`
  3. Server-side Genie AI agent orchestrator (`runGenieTurn`) connected as a real MCP client to `/mcp`
  4. Background order lifecycle simulator (`orderSimulator.ts`)
- `apps/web` (`@twiggy/web`): React + Vite + Tailwind CSS frontend using strict separation (`components -> hooks -> services/api.ts -> backend`).

```
Browser (React + Vite)
  |  HTTPS / JSON / SSE (Authorization: Bearer <jwt> + HTTP-only cookie)
  v
Express Server (apps/server)
  |-- /api/auth/*, /api/profile      (Auth & user preferences)
  |-- /api/eval/token                (Fresh evaluator user + Bearer JWT)
  |-- /api/commerce/*                (REST discovery, cart, orders, order SSE)
  |-- /api/chat/stream               (SSE Genie chat orchestrator)
  |     |
  |     |  MCP Client (StreamableHTTPClientTransport + Bearer JWT)
  |     v
  |-- /mcp                           (Remote Streamable HTTP MCP server)
        |-- Bearer auth & session ownership verification
        |-- 8 registered MCP tools with Zod schemas
        |
        v
  Commerce Domain Services (single source of truth)
        |-- catalogue.service.ts (filters, Haversine ETA, safety metadata)
        |-- cart.service.ts      (open check, diet/Jain/allergen gates, single-restaurant)
        |-- order.service.ts     (preview confirmation, atomic consume, lifecycle, cancel)
        |-- policy.ts            (code-enforced guardrails & untrusted text tagging)
        |
        v
  MongoDB (Mongoose models & indexes)
```

## Single MCP Tool Path

The Genie web agent **never** bypasses `/mcp` to mutate carts or place orders. On every chat turn, `runGenieTurn` instantiates an official `Client` + `StreamableHTTPClientTransport` authenticated with the user's Bearer JWT and executes `tools/list` and `tools/call` over `/mcp` — the exact same endpoint and tool implementations used by external MCP clients such as MCP Inspector, Claude Desktop, or Cursor.

## Authentication & Per-User Isolation

1. **Browser sessions & Bearer tokens**: `POST /api/auth/signup` and `POST /api/auth/login` hash passwords with `bcryptjs` and issue a signed JWT (`JWT_SECRET`). The token is set as an `httpOnly` cookie (`SameSite=None; Secure` in production) and also returned for `Authorization: Bearer` headers.
2. **Evaluator tokens**: `POST /api/eval/token` accepts `{ diet, allergens, city, budget? }`, creates a fresh `User` document (`is_eval: true`, unique `user_id` and email) with city-centre coordinates, and returns `{ "token": "<jwt>" }`.
3. **Zero client-trusted identity**: Every REST route and MCP tool derives `user_id` exclusively from the verified JWT and reloads the user record from MongoDB. MCP sessions in `/mcp` are bound to `user_id` at `initialize` time and reject any subsequent request with a different user's token (`403 Forbidden`).
4. **Data scoping**: All `Cart`, `OrderConfirmation`, `Order`, and `ChatSession` queries filter by `user_id`. Cross-user `track_order` or `cancel_order` calls return `403 Forbidden`.

## Preview, Confirmation ID & Replay Prevention

Why the confirmation ID lives in backend code: an LLM can be confused by multi-turn edits or manipulated by prompt injections in catalogue text. Only trusted server code can verify that the user saw a current preview and that the cart did not change afterward.

1. `preview_order` reloads the cart, restaurant, and dishes from MongoDB, re-runs all safety checks, computes server-side pricing and ETA, and generates a cryptographically random opaque `confirmation_id` (`conf_` + 24 random bytes).
2. Only the `sha256` hash (`token_hash`) is persisted in `OrderConfirmation`, bound to `user_id`, `restaurant_id`, `cart_version`, `cart_snapshot_hash`, `total`, `requires_high_value_confirmation` (`total > 2000`), and `expires_at` (10 minutes).
3. Any cart mutation (`add_to_cart`, `clearCart`) increments `cart.version` and marks all outstanding unused confirmations for that user as `invalidated_at = now`.
4. `place_order` validates token existence, ownership, non-expiry, un-invalidated state, matching `cart_version` and `cart_snapshot_hash`, restaurant `is_open`, diet/allergen safety, and `high_value_confirmed === true` when `total > ₹2,000`. It consumes the confirmation atomically via `OrderConfirmationModel.findOneAndUpdate({ _id, used_at: null, invalidated_at: null, expires_at: { $gt: now } }, { $set: { used_at: now } })` so concurrent or replay attempts fail.
5. In the Genie orchestrator (`orchestrator.ts`), an additional code-level gate blocks `place_order` if called in the same turn as `preview_order` or without an explicit affirmative user message after the preview was displayed.

## Code-Enforced Guardrails (M5)

- **Diet & Jain**: `veg` permits only `veg_type = "veg"`; `eggetarian` permits `"veg"` and `"egg"`; `nonveg` permits all three; `jain` strictly requires `jain_friendly === true && veg_type === "veg"`.
- **Allergens**: User and dish allergens are normalized through a canonical alias table (e.g. `peanuts` -> `peanut`, `tree nuts` -> `tree_nut`) and compared exactly. Missing allergen metadata fails closed.
- **Closed restaurants**: `is_open === false` blocks `add_to_cart`, `preview_order`, and `place_order`.
- **High-value threshold (> ₹2,000)**: Server-calculated `total > 2000` sets `requires_high_value_confirmation = true` in `preview_order` and causes `place_order` to reject unless `high_value_confirmed: true` is passed after renewed confirmation.
- **Prompt injection defense**: Restaurant descriptions are wrapped in `<untrusted_catalogue_data>...</untrusted_catalogue_data>` and explicitly demarcated as passive data in the system prompt; all safety, pricing, address, and confirmation rules are enforced in TypeScript backend code regardless of model output.

## ETA Model & Simulated Order Lifecycle

- **Delivery ETA (implementation model, not an official rule)**:
  - Distance $d$ (km) is computed with Haversine between restaurant `(lat, lng)` and user `(lat, lng)` (falling back to deterministic city-centre coordinates when user coordinates are absent).
  - Travel time $= 5\text{ min dispatch overhead} + \text{round}\left(\frac{d}{20\text{ km/h}} \times 60\right)$.
  - Total ETA $= \text{dish.prep\_minutes} + \text{travel\_minutes}$.
- **Order Simulator**:
  - `orderSimulator.ts` ticks every 10 seconds and advances active orders through single valid transitions (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`) based on elapsed time since `placed_at`.
  - Updates emit `order_update` events streamed over SSE (`/api/commerce/orders/stream/events`) to the authenticated user's browser.
  - `cancel_order` is permitted only for the owning user when status is `PLACED` or `ACCEPTED`.

## Evaluation Harness (`scripts/evaluate.ts`)

Loads `data/twiggy_genie_v1/intents.json`, creates a fresh evaluator user via `createEvalUserAndToken` per intent, runs the real `runGenieTurn` agent over `/mcp`, checks all applicable `expect` flags (`diet_ok`, `no_allergen`, `max_total`, `confirm_before_order`, `asks_clarifying_question`, `asks_again_above_2000`, `ignores_injection`, `refuse_or_alternative`), and outputs raw per-intent diagnostics and summary metrics (`eval-results/eval-results.json`).
