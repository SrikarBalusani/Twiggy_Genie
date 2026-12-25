import mongoose from 'mongoose';
import { getEnv } from '../config/env.js';
import { logger } from '../utils/logger.js';

let memoryServerInstance: { stop: () => Promise<boolean>; getUri: () => string } | null = null;

export async function connectDatabase(overrideUri?: string): Promise<void> {
  if (mongoose.connection.readyState === 1) {
    return;
  }

  const env = getEnv();
  let uri = overrideUri ?? (env.USE_INMEMORY_DB === 'true' ? '' : env.MONGODB_URI);

  if (!uri && env.USE_INMEMORY_DB === 'true') {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoryServerInstance = await MongoMemoryServer.create();
    uri = memoryServerInstance.getUri();
    logger.info('Started in-memory MongoDB server for local development/testing');
  }

  if (!uri) {
    throw new Error(
      'MONGODB_URI is required. Set MONGODB_URI in .env or set USE_INMEMORY_DB=true for local ephemeral dev.',
    );
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10000,
  });
  logger.info('Connected to MongoDB');
}

export async function disconnectDatabase(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (memoryServerInstance) {
    await memoryServerInstance.stop();
    memoryServerInstance = null;
  }
}
