import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { getEnv } from './config/env.js';
import { mcpRouter } from './mcp/transport.js';
import { globalErrorHandler } from './middleware/errorHandler.js';
import { authRouter } from './modules/auth/auth.routes.js';
import { chatRouter } from './modules/chat/chat.routes.js';
import { commerceRouter } from './modules/commerce/commerce.routes.js';
import { evalRouter } from './modules/eval/eval.routes.js';
import { profileRouter } from './modules/profile/profile.routes.js';

export function createApp() {
  const app = express();
  const env = getEnv();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
    }),
  );

  const allowedOrigins = env.FRONTEND_URL.split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
      exposedHeaders: ['mcp-session-id'],
    }),
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'twiggy-genie-server',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/eval', evalRouter);
  app.use('/api/commerce', commerceRouter);
  app.use('/api/chat', chatRouter);
  app.use('/mcp', mcpRouter);

  app.use(globalErrorHandler);

  return app;
}
