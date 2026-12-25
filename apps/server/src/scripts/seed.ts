import { connectDatabase, disconnectDatabase } from '../db/connection.js';
import { seedDataset } from '../commerce/seed.service.js';
import { logger } from '../utils/logger.js';

async function main() {
  try {
    await connectDatabase();
    const result = await seedDataset();
    logger.info('Seed command completed', result);
    process.exitCode = 0;
  } catch (err) {
    logger.error('Seed command failed', {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exitCode = 1;
  } finally {
    await disconnectDatabase();
  }
}

void main();
