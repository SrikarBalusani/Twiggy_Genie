import crypto from 'node:crypto';
import { Router } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import type { UserContext } from '../commerce/catalogue.service.js';
import { UserModel } from '../db/models/User.js';
import { authenticateBearerOnly, type AuthenticatedRequest } from '../middleware/auth.js';
import { serializeUser } from '../modules/auth/auth.service.js';
import { logger } from '../utils/logger.js';
import { createTwiggyMcpServer } from './server.js';

interface McpSessionEntry {
  userId: string;
  transport: StreamableHTTPServerTransport;
  closeServer: () => Promise<void>;
}

const sessions = new Map<string, McpSessionEntry>();

export const mcpRouter = Router();

mcpRouter.use(authenticateBearerOnly);

async function fetchFreshUserContext(userId: string, fallback: UserContext): Promise<UserContext> {
  const fresh = await UserModel.findOne({ user_id: userId }).lean();
  return fresh ? serializeUser(fresh) : fallback;
}

mcpRouter.post('/', async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const sessionId = req.headers['mcp-session-id'] as string | undefined;

  try {
    if (sessionId && sessions.has(sessionId)) {
      const entry = sessions.get(sessionId)!;
      if (entry.userId !== user.user_id) {
        res.status(403).json({
          jsonrpc: '2.0',
          error: { code: -32003, message: 'Forbidden: MCP session belongs to another user' },
          id: null,
        });
        return;
      }
      await entry.transport.handleRequest(req, res, req.body);
      return;
    }

    if (!sessionId && isInitializeRequest(req.body)) {
      const mcpServer = createTwiggyMcpServer(() => fetchFreshUserContext(user.user_id, user));
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => crypto.randomUUID(),
        onsessioninitialized: (newSessionId) => {
          sessions.set(newSessionId, {
            userId: user.user_id,
            transport,
            closeServer: () => mcpServer.close(),
          });
        },
      });

      transport.onclose = () => {
        if (transport.sessionId) {
          sessions.delete(transport.sessionId);
        }
      };

      await mcpServer.connect(transport);
      await transport.handleRequest(req, res, req.body);
      return;
    }

    // Per the MCP spec, 404 tells clients to re-initialize (e.g. after a server restart).
    res.status(sessionId ? 404 : 400).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Bad Request: Missing or unknown mcp-session-id for non-initialize request',
      },
      id: null,
    });
  } catch (err) {
    logger.error('MCP POST /mcp error', {
      error: err instanceof Error ? err.message : String(err),
    });
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal MCP server error' },
        id: null,
      });
    }
  }
});

mcpRouter.get('/', async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const sessionId = req.headers['mcp-session-id'] as string | undefined;
  if (!sessionId || !sessions.has(sessionId)) {
    res.status(400).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Invalid or missing mcp-session-id header' },
      id: null,
    });
    return;
  }

  const entry = sessions.get(sessionId)!;
  if (entry.userId !== user.user_id) {
    res.status(403).json({
      jsonrpc: '2.0',
      error: { code: -32003, message: 'Forbidden: MCP session belongs to another user' },
      id: null,
    });
    return;
  }

  await entry.transport.handleRequest(req, res);
});

mcpRouter.delete('/', async (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const sessionId = req.headers['mcp-session-id'] as string | undefined;
  if (!sessionId || !sessions.has(sessionId)) {
    res.status(400).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Invalid or missing mcp-session-id header' },
      id: null,
    });
    return;
  }

  const entry = sessions.get(sessionId)!;
  if (entry.userId !== user.user_id) {
    res.status(403).json({
      jsonrpc: '2.0',
      error: { code: -32003, message: 'Forbidden: MCP session belongs to another user' },
      id: null,
    });
    return;
  }

  await entry.transport.handleRequest(req, res);
  sessions.delete(sessionId);
  await entry.closeServer();
});
