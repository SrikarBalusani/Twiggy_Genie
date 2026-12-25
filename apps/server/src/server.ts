import { createApp } from './app.js';
import { ensureDatasetSeededIfEmpty } from './commerce/seed.service.js';
import { getEnv } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './db/connection.js';
import { startOrderSimulator, stopOrderSimulator } from './jobs/orderSimulator.js';
import { logger } from './utils/logger.js';

async function bootstrap() {
  const env = getEnv();
  await connectDatabase();
  await ensureDatasetSeededIfEmpty();

  const app = createApp();
  const server = app.listen(env.PORT, () => {
    const addr = server.address();
    if (addr && typeof addr === 'object') {
      app.locals.serverPort = addr.port;
    }
    logger.info('Twiggy Genie server listening', {
      port: env.PORT,
      nodeEnv: env.NODE_ENV,
      mcpEndpoint: `${env.PUBLIC_API_BASE_URL}/mcp`,
    });
  });

  startOrderSimulator();

  const shutdown = async () => {
    logger.info('Shutting down Twiggy Genie server...');
    stopOrderSimulator();
    server.close();
    await disconnectDatabase();
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void bootstrap().catch((err) => {
  logger.error('Failed to start Twiggy Genie server', {
    error: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
