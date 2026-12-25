import { Router } from 'express';
import { ChatMessageInputSchema } from '@twiggy/shared';
import { getActiveLlmConfig, getEnv } from '../../config/env.js';
import { isLlmConfigured } from '../../agent/llmProvider.js';
import { runGenieTurn } from '../../agent/orchestrator.js';
import { ChatSessionModel } from '../../db/models/ChatSession.js';
import { authenticateRequest, type AuthenticatedRequest } from '../../middleware/auth.js';
import { chatRateLimiter } from '../../middleware/rateLimit.js';
import { ForbiddenError, NotFoundError } from '../../utils/errors.js';

export const chatRouter = Router();

chatRouter.use(authenticateRequest);

chatRouter.get('/status', (_req, res) => {
  const cfg = getActiveLlmConfig();
  res.json({
    llm_configured: isLlmConfigured(),
    provider: cfg.provider,
    model: cfg.model,
  });
});

chatRouter.get('/sessions', async (req: AuthenticatedRequest, res, next) => {
  try {
    const sessions = await ChatSessionModel.find({ user_id: req.user!.user_id })
      .sort({ updated_at: -1 })
      .limit(20)
      .select('session_id updated_at messages')
      .lean();
    res.json({
      sessions: sessions.map((s) => ({
        session_id: s.session_id,
        updated_at: s.updated_at,
        message_count: s.messages.length,
        last_message: s.messages[s.messages.length - 1]?.content?.slice(0, 100) ?? '',
      })),
    });
  } catch (err) {
    next(err);
  }
});

chatRouter.get('/sessions/:sessionId', async (req: AuthenticatedRequest, res, next) => {
  try {
    const session = await ChatSessionModel.findOne({
      session_id: String(req.params.sessionId),
    }).lean();
    if (!session) {
      throw new NotFoundError('Chat session not found');
    }
    if (session.user_id !== req.user!.user_id) {
      throw new ForbiddenError('Cannot access another user chat session');
    }
    res.json({ session });
  } catch (err) {
    next(err);
  }
});

chatRouter.post('/message', chatRateLimiter, async (req: AuthenticatedRequest, res, next) => {
  try {
    const input = ChatMessageInputSchema.parse(req.body);
    const port = (req.app.locals.serverPort as number | undefined) ?? getEnv().PORT;
    const mcpBaseUrl = `http://127.0.0.1:${port}/mcp`;

    const result = await runGenieTurn({
      user: req.user!,
      bearerToken: req.rawToken!,
      sessionId: input.session_id,
      userMessage: input.message,
      mcpBaseUrl,
    });

    res.json(result);
  } catch (err) {
    next(err);
  }
});

chatRouter.post('/stream', chatRateLimiter, async (req: AuthenticatedRequest, res) => {
  let closed = false;
  const abortController = new AbortController();
  // res 'close' tracks the client connection; req 'close' fires once the body is read.
  res.on('close', () => {
    closed = true;
    abortController.abort();
  });

  const sendEvent = (event: string, data: unknown) => {
    if (closed) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    const input = ChatMessageInputSchema.parse(req.body);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    sendEvent('status', { message: 'Thinking...' });

    const port = (req.app.locals.serverPort as number | undefined) ?? getEnv().PORT;
    const mcpBaseUrl = `http://127.0.0.1:${port}/mcp`;

    const result = await runGenieTurn({
      user: req.user!,
      bearerToken: req.rawToken!,
      sessionId: input.session_id,
      userMessage: input.message,
      mcpBaseUrl,
      signal: abortController.signal,
      callbacks: {
        onStatus: (message) => sendEvent('status', { message }),
        onToolCall: (trace) => sendEvent('tool_call', trace),
        onDelta: (chunk) => sendEvent('delta', { text: chunk }),
      },
    });

    sendEvent('done', result);
    if (!closed) res.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Stream failed';
    if (!res.headersSent) {
      res.status(400).json({ error: { code: 'CHAT_ERROR', message } });
      return;
    }
    sendEvent('error', { message });
    if (!closed) res.end();
  }
});
