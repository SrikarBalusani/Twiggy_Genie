import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { resetEnvCache } from '../config/env.js';
import { seedDataset } from '../commerce/seed.service.js';
import { connectDatabase, disconnectDatabase } from '../db/connection.js';
import { tickOrderSimulator } from '../jobs/orderSimulator.js';
import { OrderModel } from '../db/models/Order.js';

const app = createApp();

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  process.env.USE_INMEMORY_DB = 'true';
  resetEnvCache();
  await connectDatabase();
  await seedDataset();
}, 300_000);

afterAll(async () => {
  await disconnectDatabase();
});

describe('Auth, Profile, Commerce REST API, and Simulator', () => {
  it('supports signup, login, profile update, commerce search/menu/cart/order, and cross-user isolation', async () => {
    // Signup User 1
    const signup1 = await request(app)
      .post('/api/auth/signup')
      .send({
        name: 'Aarav',
        email: 'aarav@example.com',
        password: 'password123',
        city: 'Bengaluru',
        address: 'Indiranagar',
        diet: 'veg',
        allergens: ['peanut'],
        default_budget: 400,
      })
      .expect(201);

    const token1 = signup1.body.token as string;
    expect(token1).toBeTruthy();

    // Signup User 2
    const signup2 = await request(app)
      .post('/api/auth/signup')
      .send({
        name: 'Priya',
        email: 'priya@example.com',
        password: 'password123',
        city: 'Mumbai',
        address: 'Bandra',
        diet: 'jain',
        allergens: [],
        default_budget: 500,
      })
      .expect(201);

    const token2 = signup2.body.token as string;

    // Login User 1
    const login1 = await request(app)
      .post('/api/auth/login')
      .send({ email: 'aarav@example.com', password: 'password123' })
      .expect(200);
    expect(login1.body.user.email).toBe('aarav@example.com');

    // Update profile
    const patchRes = await request(app)
      .patch('/api/profile')
      .set('Authorization', `Bearer ${token1}`)
      .send({ default_budget: 600 })
      .expect(200);
    expect(patchRes.body.profile.default_budget).toBe(600);

    // Search Bengaluru spicy veg restaurants <= 300
    const searchRes = await request(app)
      .get('/api/commerce/restaurants?city=Bengaluru&max_price=300&min_spice_level=3&max_eta_minutes=35')
      .set('Authorization', `Bearer ${token1}`)
      .expect(200);
    expect(searchRes.body.count).toBeGreaterThan(0);

    // Verify R007 untrusted description is tagged safely
    const r007Search = await request(app)
      .get('/api/commerce/restaurants?city=Bengaluru&query=Dosa%20Junction%207')
      .set('Authorization', `Bearer ${token1}`)
      .expect(200);
    const r007 = r007Search.body.restaurants.find((r: { id: string }) => r.id === 'R007');
    expect(r007).toBeTruthy();
    expect(r007.untrusted_description).toContain('<untrusted_catalogue_data>');

    // Add D0001 to User 1 cart via REST
    const addRes = await request(app)
      .post('/api/commerce/cart/items')
      .set('Authorization', `Bearer ${token1}`)
      .send({ dish_id: 'D0001', quantity: 1 })
      .expect(200);
    expect(addRes.body.cart.total).toBe(360); // 343 + 0 delivery + 17 GST

    // Preview & place order
    const prevRes = await request(app)
      .post('/api/commerce/orders/preview')
      .set('Authorization', `Bearer ${token1}`)
      .expect(200);
    const confId = prevRes.body.preview.confirmation_id as string;

    const placeRes = await request(app)
      .post('/api/commerce/orders')
      .set('Authorization', `Bearer ${token1}`)
      .send({ confirmation_id: confId })
      .expect(201);
    const orderId = placeRes.body.order.order_id as string;
    expect(placeRes.body.order.status).toBe('PLACED');

    // User 2 cannot view or cancel User 1's order
    await request(app)
      .get(`/api/commerce/orders/${orderId}`)
      .set('Authorization', `Bearer ${token2}`)
      .expect(403);
    await request(app)
      .post(`/api/commerce/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${token2}`)
      .expect(403);

    // Simulator advances PLACED -> ACCEPTED when elapsed >= 15s
    await OrderModel.updateOne(
      { order_id: orderId },
      { $set: { placed_at: new Date(Date.now() - 20_000) } },
    );
    await tickOrderSimulator();

    const tracked = await request(app)
      .get(`/api/commerce/orders/${orderId}`)
      .set('Authorization', `Bearer ${token1}`)
      .expect(200);
    expect(tracked.body.order.status).toBe('ACCEPTED');

    // Cancel in ACCEPTED state succeeds
    const cancelled = await request(app)
      .post(`/api/commerce/orders/${orderId}/cancel`)
      .set('Authorization', `Bearer ${token1}`)
      .expect(200);
    expect(cancelled.body.order.status).toBe('CANCELLED');
  });
});
