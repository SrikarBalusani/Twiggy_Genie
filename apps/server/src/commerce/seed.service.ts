import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RestaurantModel } from '../db/models/Restaurant.js';
import { DishModel } from '../db/models/Dish.js';
import { logger } from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATASET_DIR = path.resolve(__dirname, '../../../../data/twiggy_genie_v1');

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export async function seedDataset(datasetDir = DEFAULT_DATASET_DIR): Promise<{
  restaurantsCount: number;
  dishesCount: number;
}> {
  const restaurantsPath = path.join(datasetDir, 'restaurants.json');
  const dishesPath = path.join(datasetDir, 'dishes.json');

  const [restaurantsRaw, dishesRaw] = await Promise.all([
    fs.readFile(restaurantsPath, 'utf-8'),
    fs.readFile(dishesPath, 'utf-8'),
  ]);

  const restaurants = JSON.parse(restaurantsRaw) as RawRestaurant[];
  const dishes = JSON.parse(dishesRaw) as RawDish[];

  const restaurantIds = new Set(restaurants.map((r) => r.id));
  const invalidDishes = dishes.filter((d) => !restaurantIds.has(d.restaurant_id));
  if (invalidDishes.length > 0) {
    throw new Error(
      `Dataset integrity check failed: ${invalidDishes.length} dish(es) reference unknown restaurant_id.`,
    );
  }

  await RestaurantModel.bulkWrite(
    restaurants.map((r) => ({
      updateOne: {
        filter: { id: r.id },
        update: { $set: r },
        upsert: true,
      },
    })),
  );

  await DishModel.bulkWrite(
    dishes.map((d) => ({
      updateOne: {
        filter: { id: d.id },
        update: { $set: d },
        upsert: true,
      },
    })),
  );

  logger.info('Seeded Twiggy Genie dataset', {
    restaurantsCount: restaurants.length,
    dishesCount: dishes.length,
  });

  return {
    restaurantsCount: restaurants.length,
    dishesCount: dishes.length,
  };
}

export async function ensureDatasetSeededIfEmpty(): Promise<void> {
  const count = await RestaurantModel.countDocuments();
  if (count === 0) {
    await seedDataset();
  }
}
