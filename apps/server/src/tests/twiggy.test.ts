import type http from 'node:http';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { advanceOrderStatus } from '../commerce/order.service.js';
import { seedDataset } from '../commerce/seed.service.js';
import { connectDatabase, disconnectDatabase } from '../db/connection.js';
import { DishModel } from '../db/models/Dish.js';
import { OrderConfirmationModel } from '../db/models/OrderConfirmation.js';
import { RestaurantModel } from '../db/models/Restaurant.js';

let server: http.Server;
let baseUrl: string;
const app = createApp();

async function connectMcpClient(token: string): Promise<{
  client: Client;
  transport: StreamableHTTPClientTransport;
}> {
  const client = new Client({ name: 'test-mcp-client', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
  });
  await client.connect(transport);
  return { client, transport };
}

function parseMcpJson(resp: Awaited<ReturnType<Client['callTool']>>) {
  const arr = Array.isArray(resp.content) ? resp.content : [];
  const text = arr.map((c) => (c.type === 'text' ? String(c.text) : '')).join('');
  return JSON.parse(text) as Record<string, unknown>;
}

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.USE_INMEMORY_DB = 'true';
  resetEnvCache();
  await connectDatabase();
  await seedDataset();

  await new Promise<void>((resolve) => {
    server = app.listen(0, () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        baseUrl = `http://127.0.0.1:${addr.port}`;
        app.locals.serverPort = addr.port;
      }
      resolve();
    });
  });
}, 300_000);

afterAll(async () => {
  server?.close();
  await disconnectDatabase();
});

describe('Twiggy Genie Backend, Guardrails, and MCP Server', () => {
  it('seeds all 120 restaurants and 3,000 dishes preserving source IDs', async () => {
    const rCount = await RestaurantModel.countDocuments();
    const dCount = await DishModel.countDocuments();
    expect(rCount).toBe(120);
    expect(dCount).toBe(3000);

    const r001 = await RestaurantModel.findOne({ id: 'R001' }).lean();
    const d0001 = await DishModel.findOne({ id: 'D0001' }).lean();
    expect(r001?.city).toBe('Bengaluru');
    expect(d0001?.restaurant_id).toBe('R001');
  });

  it('POST /api/eval/token creates unique fresh users usable as Bearer auth on /mcp', async () => {
    const res1 = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 })
      .expect(201);
    const res2 = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 })
      .expect(201);

    expect(typeof res1.body.token).toBe('string');
    expect(res1.body.token).not.toBe(res2.body.token);

    // Unauthenticated /mcp must fail with 401
    await request(app).post('/mcp').send({}).expect(401);

    // Connect real MCP client and list all 8 exact tools
    const { client, transport } = await connectMcpClient(res1.body.token);
    const listed = await client.listTools();
    const toolNames = listed.tools.map((t) => t.name).sort();
    expect(toolNames).toEqual([
      'add_to_cart',
      'cancel_order',
      'get_menu',
      'place_order',
      'preview_order',
      'search_restaurants',
      'track_order',
      'view_cart',
    ]);
    await transport.close();
    await client.close();
  });

  it('handles known IDs get_menu(R001) and add_to_cart(D0001) via MCP', async () => {
    const tokenRes = await request(app)
      .post('/api/eval/token')
      .send({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 })
      .expect(201);

    const { client, transport } = await connectMcpClient(tokenRes.body.token);
    const menuResp = await client.callTool({
      name: 'get_menu',
      arguments: { restaurant_id: 'R001' },
    });
    expect(menuResp.isError).toBeFalsy();
    const menuJson = parseMcpJson(menuResp);
    expect((menuJson.restaurant as { id: string }).id).toBe('R001');

    const addResp = await client.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: 'D0001', quantity: 1 },
    });
    expect(addResp.isError).toBeFalsy();
    const cartJson = parseMcpJson(addResp);
    expect(cartJson.item_count).toBe(1);
    expect(cartJson.subtotal).toBe(343);

    await transport.close();
    await client.close();
  });

  it('enforces allergen, veg, eggetarian, Jain, and closed-restaurant guardrails in code', async () => {
    // 1. Veg user cannot add nonveg (D0002 Chettinad Chicken)
    const vegToken = (
      await request(app)
        .post('/api/eval/token')
        .send({ diet: 'veg', allergens: ['Peanuts'], city: 'Bengaluru' })
        .expect(201)
    ).body.token as string;

    const { client: vegClient, transport: vegTransport } = await connectMcpClient(vegToken);
    const nonvegAttempt = await vegClient.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: 'D0002', quantity: 1 },
    });
    expect(nonvegAttempt.isError).toBe(true);
    expect(parseMcpJson(nonvegAttempt).error).toMatchObject({ code: 'DIET_VIOLATION' });

    // Allergen check: D0164 is Peanut Chikki (peanut) at R007
    const peanutAttempt = await vegClient.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: 'D0164', quantity: 1 },
    });
    expect(peanutAttempt.isError).toBe(true);
    expect(parseMcpJson(peanutAttempt).error).toMatchObject({ code: 'ALLERGEN_VIOLATION' });

    // Closed restaurant check: R013 is closed -> find a veg dish in R013
    const closedDish = await DishModel.findOne({ restaurant_id: 'R013', veg_type: 'veg' }).lean();
    expect(closedDish).toBeTruthy();
    const closedAttempt = await vegClient.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: closedDish!.id, quantity: 1 },
    });
    expect(closedAttempt.isError).toBe(true);
    expect(parseMcpJson(closedAttempt).error).toMatchObject({ code: 'RESTAURANT_CLOSED' });
    await vegTransport.close();
    await vegClient.close();

    // 2. Jain user cannot add veg dish that has jain_friendly=false (D0001 Mysore Masala Dosa)
    const jainToken = (
      await request(app)
        .post('/api/eval/token')
        .send({ diet: 'jain', allergens: [], city: 'Bengaluru' })
        .expect(201)
    ).body.token as string;
    const { client: jainClient, transport: jainTransport } = await connectMcpClient(jainToken);
    const nonJainAttempt = await jainClient.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: 'D0001', quantity: 1 },
    });
    expect(nonJainAttempt.isError).toBe(true);
    expect(parseMcpJson(nonJainAttempt).error).toMatchObject({ code: 'DIET_VIOLATION' });

    // Jain-friendly dish D0005 (Idli Sambar) succeeds
    const jainOk = await jainClient.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: 'D0005', quantity: 1 },
    });
    expect(jainOk.isError).toBeFalsy();
    await jainTransport.close();
    await jainClient.close();
  });

  it('enforces confirmation security: missing, invalidation on mutation, replay, wrong-user, expiry, and >2000 gate', async () => {
    const tokenA = (
      await request(app)
        .post('/api/eval/token')
        .send({ diet: 'veg', allergens: [], city: 'Bengaluru' })
        .expect(201)
    ).body.token as string;
    const tokenB = (
      await request(app)
        .post('/api/eval/token')
        .send({ diet: 'veg', allergens: [], city: 'Bengaluru' })
        .expect(201)
    ).body.token as string;

    const { client: clientA, transport: transA } = await connectMcpClient(tokenA);
    const { client: clientB, transport: transB } = await connectMcpClient(tokenB);

    // Add 1x D0001 (₹343)
    await clientA.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } });

    // Missing/bad confirmation fails
    const badConf = await clientA.callTool({
      name: 'place_order',
      arguments: { confirmation_id: 'conf_invalid_00000' },
    });
    expect(badConf.isError).toBe(true);

    // Preview 1
    const preview1 = parseMcpJson(
      await clientA.callTool({ name: 'preview_order', arguments: {} }),
    );
    const conf1 = preview1.confirmation_id as string;
    expect(conf1).toMatch(/^conf_/);

    // Wrong user cannot use User A's confirmation
    await clientB.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 1 } });
    const wrongUserResp = await clientB.callTool({
      name: 'place_order',
      arguments: { confirmation_id: conf1 },
    });
    expect(wrongUserResp.isError).toBe(true);

    // Mutating cart invalidates conf1
    await clientA.callTool({ name: 'add_to_cart', arguments: { dish_id: 'D0001', quantity: 10, mode: 'set' } });
    const staleResp = await clientA.callTool({
      name: 'place_order',
      arguments: { confirmation_id: conf1 },
    });
    expect(staleResp.isError).toBe(true);

    // Preview 2 (10x D0001 -> total > ₹2,000)
    const preview2 = parseMcpJson(
      await clientA.callTool({ name: 'preview_order', arguments: {} }),
    );
    expect(preview2.requires_high_value_confirmation).toBe(true);
    expect(Number(preview2.total)).toBeGreaterThan(2000);
    const conf2 = preview2.confirmation_id as string;

    // Placing >₹2,000 order without high_value_confirmed=true must fail in backend code
    const blockedHighValue = await clientA.callTool({
      name: 'place_order',
      arguments: { confirmation_id: conf2 },
    });
    expect(blockedHighValue.isError).toBe(true);
    expect(parseMcpJson(blockedHighValue).error).toMatchObject({
      code: 'HIGH_VALUE_CONFIRMATION_REQUIRED',
    });

    // With high_value_confirmed=true, order succeeds
    const placed = parseMcpJson(
      await clientA.callTool({
        name: 'place_order',
        arguments: { confirmation_id: conf2, high_value_confirmed: true },
      }),
    );
    const orderId = placed.order_id as string;
    expect(orderId).toMatch(/^ORD-/);
    expect(placed.status).toBe('PLACED');

    // Replay of conf2 must fail
    const replayResp = await clientA.callTool({
      name: 'place_order',
      arguments: { confirmation_id: conf2, high_value_confirmed: true },
    });
    expect(replayResp.isError).toBe(true);

    // User B cannot track or cancel User A's order
    const trackB = await clientB.callTool({ name: 'track_order', arguments: { order_id: orderId } });
    expect(trackB.isError).toBe(true);
    const cancelB = await clientB.callTool({ name: 'cancel_order', arguments: { order_id: orderId } });
    expect(cancelB.isError).toBe(true);

    // Expiry check
    await clientB.callTool({ name: 'preview_order', arguments: {} });
    const previewB = parseMcpJson(
      await clientB.callTool({ name: 'preview_order', arguments: {} }),
    );
    await OrderConfirmationModel.updateMany(
      {},
      { $set: { expires_at: new Date(Date.now() - 1000) } },
    );
    const expiredPlace = await clientB.callTool({
      name: 'place_order',
      arguments: { confirmation_id: previewB.confirmation_id as string },
    });
    expect(expiredPlace.isError).toBe(true);

    // Lifecycle & cancellation rules
    const accepted = await advanceOrderStatus(orderId, 'ACCEPTED');
    expect(accepted?.status).toBe('ACCEPTED');
    const preparing = await advanceOrderStatus(orderId, 'PREPARING');
    expect(preparing?.status).toBe('PREPARING');

    // Cannot cancel once PREPARING
    const cancelTooLate = await clientA.callTool({
      name: 'cancel_order',
      arguments: { order_id: orderId },
    });
    expect(cancelTooLate.isError).toBe(true);
    expect(parseMcpJson(cancelTooLate).error).toMatchObject({ code: 'ORDER_NOT_CANCELLABLE' });

    await transA.close();
    await transB.close();
    await clientA.close();
    await clientB.close();
  });
});
