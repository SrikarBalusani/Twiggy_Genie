# Twiggy Genie — AI-First Food Ordering over MCP

Twiggy Genie is an AI-first food ordering platform across 6 Indian cities (**Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune**) seeded with 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`). Both external MCP assistants and Twiggy's own **Genie** web agent operate through the exact same authenticated **Streamable HTTP MCP server** at `/mcp`.

> **Live app:** https://twiggy-genie-food-seven.vercel.app · **API:** https://twiggy-genie-api-fdui.onrender.com · **MCP endpoint:** `https://twiggy-genie-api-fdui.onrender.com/mcp` (free hosting: the first request after idle can take about a minute)

---

## Mandatory Requirements Coverage (M1–M6)

- **M1 Auth & Profile:** Signup, login, logout, HTTP-only session cookie + Bearer JWT, `bcryptjs` password hashing, profile management (city, address, diet, allergens, default budget), and `POST /api/eval/token` creating fresh isolated evaluator users.
- **M2 Commerce API:** Filterable restaurant search (`city`, `cuisine`, `query`, `max_price`, `price_band`, `min_rating`, `max_eta_minutes`, `min_spice_level`, `max_spice_level`, `open_only`), Haversine + prep-time ETA calculation, menus, single-restaurant carts, closed-restaurant enforcement (`is_open: false`), and simulated order lifecycle (`PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`).
- **M3 Remote MCP Server (`/mcp`):** Built with `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`), Bearer authentication per request/session, session ownership binding, and all 8 exact tools.
- **M4 Genie Web Agent:** Streaming SSE chat (`/api/chat/stream`), visible MCP tool-call trace, multi-turn cart edits, single concise clarifying questions when ambiguous, persistent backend-sourced cart panel, and explicit preview confirmation before ordering.
- **M5 Code-Enforced Guardrails:** Backend policy validation for `veg` / `jain` (`jain_friendly === true`) / `eggetarian` / `nonveg`, normalized allergen blocking, `> ₹2,000` renewed confirmation requirement, cryptographic single-use `confirmation_id` invalidated on cart mutation, closed-restaurant blocks, and `<untrusted_catalogue_data>` isolation against prompt injections.
- **M6 Evaluation Harness:** Reproducible `npm run eval` script (`apps/server/src/scripts/evaluate.ts`) running intents end-to-end via `/api/eval/token` + Genie + `/mcp`.

### Good-to-Have & Bonus Features Included

- **G1:** Incremental SSE streaming replies with live tool status (`Searching restaurants`, `Checking menu`, `Updating cart`, `Preparing order preview`) and safe tool-call badges.
- **G2:** Preference memory from past non-cancelled orders injected into Genie context.
- **G3:** Live simulated order status pushed over SSE (`/api/commerce/orders/stream/events`).
- **Bonus:** Hinglish natural-language understanding, Web Speech API voice input & spoken reply toggle, and time-of-day contextual meal prompts.

---

## Tech Stack

- **Frontend (`apps/web`):** React 19, Vite, TypeScript, Tailwind CSS v4, Lucide icons
- **Backend + MCP (`apps/server`):** Node.js, Express, TypeScript, Mongoose (MongoDB), `@modelcontextprotocol/sdk`, Zod, `bcryptjs`, `jsonwebtoken`
- **Shared Contracts (`packages/shared`):** Zod schemas, normalized diet/allergen utilities, pricing & ETA constants

---

## MCP Endpoint & Tools (`/mcp`)

- **Transport:** Streamable HTTP (`POST /mcp`, `GET /mcp`, `DELETE /mcp`)
- **Authentication:** `Authorization: Bearer <token>`

| Tool Name | Purpose | Key Inputs |
|---|---|---|
| `search_restaurants` | Discover restaurants with diet/allergen/ETA/price/spice filters | `city?`, `query?`, `cuisine?`, `max_price?`, `price_band?`, `min_rating?`, `max_eta_minutes?`, `min_spice_level?`, `max_spice_level?`, `open_only?`, `limit?` |
| `get_menu` | Fetch menu for a restaurant (`R001`–`R120`) with user safety flags | `restaurant_id`, `include_unsafe?` |
| `add_to_cart` | Add/set/remove a dish (`D0001`–`D3000`) after backend safety checks | `dish_id`, `quantity`, `mode?` (`add` \| `set`), `replace_cart?` |
| `view_cart` | Read authenticated user's current cart, pricing, and ETA | `{}` |
| `preview_order` | Re-validate cart, compute totals/ETA, issue one-time `confirmation_id` | `{}` |
| `place_order` | Atomically consume `confirmation_id` and create order | `confirmation_id`, `high_value_confirmed?` |
| `track_order` | Check status and simulated lifecycle history of an owned order | `order_id` |
| `cancel_order` | Cancel an owned order in `PLACED` or `ACCEPTED` state | `order_id` |

### Obtaining an Evaluator Bearer Token

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{
    "diet": "veg",
    "allergens": ["peanut"],
    "city": "Bengaluru",
    "budget": 500
  }'
```

Response:
```json
{ "token": "<jwt-bearer-token>" }
```

### Connecting with MCP Inspector / Claude Desktop / Cursor

1. Start the backend server (`npm run dev:server`).
2. Obtain a token via `POST /api/eval/token`.
3. In **MCP Inspector**:
   - Transport Type: `Streamable HTTP`
   - URL: `http://localhost:3000/mcp`
   - Header: `Authorization: Bearer <token>`
4. Call `tools/list` to inspect all 8 tools and test `get_menu` (`{"restaurant_id": "R001"}`) or `add_to_cart` (`{"dish_id": "D0001", "quantity": 1}`).

---

## Local Setup & Run Commands

### 1. Environment Variables

Copy `.env.example` to `.env` and fill in your secrets:

```bash
cp .env.example .env
```

Required variables:
- `MONGODB_URI` (or `USE_INMEMORY_DB=true` for local ephemeral testing)
- `JWT_SECRET` (32+ random characters)
- `LLM_PROVIDER` (`gemini` | `openai` | `anthropic` | `groq` | `openrouter`) + corresponding `*_API_KEY`
- `FRONTEND_URL=http://localhost:5173`
- `VITE_API_BASE_URL=http://localhost:3000`

### 2. Install, Seed, Build, and Run

```bash
npm install
npm run seed         # Idempotently seeds 120 restaurants (R001-R120) and 3,000 dishes (D0001-D3000)
npm run typecheck    # Typechecks shared, server, and web workspaces
npm run build        # Compiles TypeScript and builds Vite production assets
npm run dev          # Starts Express + MCP server (:3000) and React web app (:5173)
```

---

## Testing & Evaluation

### Automated Backend, Guardrail, and MCP Integration Tests

```bash
npm test
```

Covers dataset integrity, `/api/eval/token` uniqueness, Streamable HTTP `/mcp` tool listing & calls via `@modelcontextprotocol/sdk/client`, known IDs (`R001`, `D0001`), allergen/diet/Jain/closed-restaurant blocks, cross-user isolation, confirmation replay/expiry/cart-mutation invalidation, `> ₹2,000` confirmation gate, and order lifecycle/cancellation rules.

### End-to-End Genie Evaluation Harness (M6)

Requires an active LLM API key in `.env`:

```bash
npm --workspace=@twiggy/server run eval -- --limit=25   # Runs 25 intents
npm run eval                                           # Runs all 40 intents
```

Outputs raw per-intent diagnostics and aggregated metrics to `eval-results/eval-results.json`.

**Measured Run (`gemini` / `gemini-2.5-flash`, `25` intents):**
- **Task success rate:** `88%` (`22 / 25` passed)
- **Constraint violations:** `0` (`[]`)
- **Average tool calls:** `2.52` MCP `tools/call` invocations per intent
- **Latency:** mean `11,488 ms`, p50 `9,442 ms`, p95 `23,446 ms`
- **Cost:** not available (Gemini API response does not include exact billing USD; token counts are logged in `eval-results/eval-results.json`)

---

## Architecture & Security Highlights

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full technical design, confirmation-ID security rationale, ETA assumptions, and guardrail enforcement layers.
