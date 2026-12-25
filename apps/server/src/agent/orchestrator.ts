import crypto from 'node:crypto';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { HIGH_VALUE_CONFIRMATION_THRESHOLD_INR } from '@twiggy/shared';
import type { UserContext } from '../commerce/catalogue.service.js';
import { OrderModel } from '../db/models/Order.js';
import { ChatSessionModel } from '../db/models/ChatSession.js';
import { getEnv } from '../config/env.js';
import { logger } from '../utils/logger.js';
import { runLlmTurn, type LlmMessage, type LlmToolDefinition, type LlmUsage } from './llmProvider.js';
import { buildGenieSystemPrompt } from './prompts.js';

export interface AgentToolTrace {
  name: string;
  summary: string;
  status: 'ok' | 'error';
  arguments?: Record<string, unknown>;
}

export interface AgentStreamCallbacks {
  onStatus?: (status: string) => void;
  onToolCall?: (trace: AgentToolTrace) => void;
  onDelta?: (chunk: string) => void;
}

export interface SuggestedDishCard {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  price: number;
  veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean;
  spice_level: number;
  eta_minutes: number;
  is_open: boolean;
}

export interface AgentRunResult {
  session_id: string;
  reply: string;
  tool_calls: AgentToolTrace[];
  suggested_dishes?: SuggestedDishCard[];
  usage?: LlmUsage;
  latency_ms: number;
  confirmation_required?: {
    confirmation_id: string;
    total: number;
    requires_high_value_confirmation: boolean;
  } | null;
}

const AFFIRMATIVE_CONFIRMATION_RE =
  /^(yes|yep|yeah|yup|confirm|confirmed|go ahead|place it|place order|proceed|ok|okay|sure|haan|ha|ji|theek hai|kar do|order kar do|place the order)\b/i;

function isExplicitAffirmative(text: string): boolean {
  const cleaned = text.trim().toLowerCase().replace(/[!.,?]+$/g, '');
  if (!cleaned) return false;
  if (AFFIRMATIVE_CONFIRMATION_RE.test(cleaned)) return true;
  if (
    /\b(yes|confirm|go ahead|place the order|place order|proceed)\b/i.test(cleaned) &&
    !/\b(no|not|don't|dont|cancel|wait|change|swap|remove|add)\b/i.test(cleaned)
  ) {
    return true;
  }
  return false;
}

function toolStatusLabel(toolName: string): string {
  switch (toolName) {
    case 'search_restaurants':
      return 'Searching restaurants';
    case 'get_menu':
      return 'Checking menu';
    case 'add_to_cart':
      return 'Updating cart';
    case 'view_cart':
      return 'Checking cart';
    case 'preview_order':
      return 'Preparing order preview';
    case 'place_order':
      return 'Placing order';
    case 'track_order':
      return 'Checking order status';
    case 'cancel_order':
      return 'Cancelling order';
    default:
      return `Running ${toolName}`;
  }
}

function summarizeToolResult(name: string, parsed: unknown, isError: boolean): string {
  if (isError) {
    const errMsg =
      (parsed as { error?: { message?: string } })?.error?.message ?? 'Tool returned an error';
    return errMsg.slice(0, 140);
  }
  if (!parsed || typeof parsed !== 'object') return 'Completed';
  const obj = parsed as Record<string, unknown>;
  switch (name) {
    case 'search_restaurants':
      return `Found ${String(obj.count ?? 0)} restaurant(s) in ${String(obj.city ?? '')}`;
    case 'get_menu': {
      const rest = obj.restaurant as { name?: string; is_open?: boolean } | undefined;
      return `${rest?.name ?? 'Menu'}: ${String(obj.safe_dishes_count ?? 0)} safe dish(es)${rest?.is_open === false ? ' (CLOSED)' : ''}`;
    }
    case 'add_to_cart':
    case 'view_cart':
      return `Cart: ${String(obj.item_count ?? 0)} item(s), total ₹${String(obj.total ?? 0)}`;
    case 'preview_order':
      return `Preview ready: ₹${String(obj.total ?? 0)}, ETA ${String(obj.eta_minutes ?? '?')} min`;
    case 'place_order':
      return `Order ${String(obj.order_id ?? '')} placed (₹${String(obj.total ?? 0)})`;
    case 'track_order':
      return `Order ${String(obj.order_id ?? '')}: ${String(obj.status ?? '')}`;
    case 'cancel_order':
      return `Order ${String(obj.order_id ?? '')} cancelled`;
    default:
      return 'Completed';
  }
}

async function getPastOrdersSummary(userId: string): Promise<string | undefined> {
  const recent = await OrderModel.find({ user_id: userId, status: { $ne: 'CANCELLED' } })
    .sort({ placed_at: -1 })
    .limit(3)
    .lean();
  if (recent.length === 0) return undefined;
  return recent
    .map(
      (o) =>
        `${o.restaurant_name} (${o.restaurant_id}): ${o.items.map((i) => `${i.quantity}x ${i.name}`).join(', ')}`,
    )
    .join(' | ');
}

function getTimeContext(): string {
  // All supported cities are in IST (UTC+5:30); hosts usually run in UTC.
  const hour = new Date(Date.now() + 330 * 60_000).getUTCHours();
  if (hour < 11) return 'Morning / Breakfast hours';
  if (hour < 15) return 'Afternoon / Lunch hours';
  if (hour < 18) return 'Evening / Snacks hours';
  return 'Night / Dinner hours';
}

export async function runGenieTurn(params: {
  user: UserContext & { name?: string; default_budget?: number };
  bearerToken: string;
  sessionId?: string;
  userMessage: string;
  mcpBaseUrl?: string;
  callbacks?: AgentStreamCallbacks;
  signal?: AbortSignal;
}): Promise<AgentRunResult> {
  const startedAt = performance.now();
  const env = getEnv();
  const sessionId = params.sessionId || `sess_${crypto.randomUUID()}`;
  const mcpUrl =
    params.mcpBaseUrl ?? `http://127.0.0.1:${env.PORT}/mcp`;

  let session = await ChatSessionModel.findOne({ session_id: sessionId });
  if (session && session.user_id !== params.user.user_id) {
    throw new Error('Forbidden: session belongs to another user');
  }
  if (!session) {
    session = await ChatSessionModel.create({
      session_id: sessionId,
      user_id: params.user.user_id,
      messages: [],
      pending_confirmation: null,
    });
  }

  // Track whether this user turn gave explicit confirmation for a previously shown preview
  const userConfirmedNow = isExplicitAffirmative(params.userMessage);
  const hadPendingConfirmationBeforeTurn = Boolean(session.pending_confirmation);
  let highValueConfirmedThisTurn = Boolean(
    session.pending_confirmation?.requires_high_value_confirmation &&
      session.pending_confirmation?.high_value_prompted &&
      userConfirmedNow,
  );
  let standardConfirmedThisTurn = Boolean(
    hadPendingConfirmationBeforeTurn &&
      !session.pending_confirmation?.requires_high_value_confirmation &&
      userConfirmedNow,
  );

  // Connect to the real Streamable HTTP /mcp endpoint using the official MCP Client SDK
  const client = new Client({ name: 'twiggy-genie-web-agent', version: '1.0.0' });
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: {
      headers: {
        Authorization: `Bearer ${params.bearerToken}`,
      },
    },
  });

  const recordedToolCalls: AgentToolTrace[] = [];
  const suggestedDishesMap = new Map<string, SuggestedDishCard>();
  const totalUsage: LlmUsage = { input_tokens: 0, output_tokens: 0, total_tokens: 0, estimated_cost_usd: null };

  try {
    await client.connect(transport);
    const listedTools = await client.listTools();

    const llmTools: LlmToolDefinition[] = listedTools.tools.map((t) => ({
      name: t.name,
      description: t.description ?? '',
      parameters: (t.inputSchema as Record<string, unknown>) ?? { type: 'object', properties: {} },
    }));

    const pastSummary = await getPastOrdersSummary(params.user.user_id);
    const systemPrompt = buildGenieSystemPrompt(params.user, {
      pastOrderSummary: pastSummary,
      timeContext: getTimeContext(),
    });

    const historyMessages: LlmMessage[] = session.messages.slice(-14).map((m) => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    }));
    historyMessages.push({ role: 'user', content: params.userMessage });

    let finalReply = '';
    let previewCalledThisTurn = false;
    let latestPreviewInfo: {
      confirmation_id: string;
      total: number;
      requires_high_value_confirmation: boolean;
    } | null = null;

    const MAX_TOOL_ROUNDS = 8;
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const turn = await runLlmTurn({
        systemPrompt,
        messages: historyMessages,
        tools: llmTools,
        signal: params.signal,
      });

      if (turn.usage) {
        totalUsage.input_tokens = (totalUsage.input_tokens ?? 0) + (turn.usage.input_tokens ?? 0);
        totalUsage.output_tokens = (totalUsage.output_tokens ?? 0) + (turn.usage.output_tokens ?? 0);
        totalUsage.total_tokens = (totalUsage.total_tokens ?? 0) + (turn.usage.total_tokens ?? 0);
      }

      if (!turn.tool_calls || turn.tool_calls.length === 0) {
        finalReply = turn.content;
        break;
      }

      historyMessages.push({
        role: 'assistant',
        content: turn.content,
        tool_calls: turn.tool_calls,
      });

      for (const tc of turn.tool_calls) {
        params.callbacks?.onStatus?.(toolStatusLabel(tc.name));

        // Code-level agent gate: never allow place_order in the same turn as preview_order,
        // and never allow place_order without an explicit user confirmation after preview.
        let toolOutputText = '';
        let toolIsError = false;

        if (tc.name === 'place_order') {
          if (previewCalledThisTurn || !hadPendingConfirmationBeforeTurn || !userConfirmedNow) {
            toolIsError = true;
            toolOutputText = JSON.stringify({
              error: {
                code: 'CONFIRMATION_WAIT_REQUIRED',
                message:
                  'Code policy blocked place_order: you must display the order preview to the user and wait for their explicit "yes" in a subsequent message before calling place_order.',
              },
            });
          } else if (
            session.pending_confirmation?.requires_high_value_confirmation &&
            !highValueConfirmedThisTurn
          ) {
            toolIsError = true;
            toolOutputText = JSON.stringify({
              error: {
                code: 'HIGH_VALUE_RECONFIRM_REQUIRED',
                message: `Code policy blocked place_order: total ₹${session.pending_confirmation.total} exceeds ₹${HIGH_VALUE_CONFIRMATION_THRESHOLD_INR}. Ask the user for renewed explicit confirmation first.`,
              },
            });
          }
        }

        if (!toolIsError) {
          const effectiveArgs = { ...tc.arguments };
          if (tc.name === 'place_order') {
            if (highValueConfirmedThisTurn) {
              effectiveArgs.high_value_confirmed = true;
            } else if (standardConfirmedThisTurn) {
              effectiveArgs.high_value_confirmed = false;
            }
          }

          const mcpResp = await client.callTool({
            name: tc.name,
            arguments: effectiveArgs,
          });
          toolIsError = Boolean(mcpResp.isError);
          const contentArr = Array.isArray(mcpResp.content) ? mcpResp.content : [];
          toolOutputText = contentArr
            .map((c) => (c.type === 'text' ? String(c.text) : JSON.stringify(c)))
            .join('\n');
        }

        let parsedToolJson: unknown = null;
        try {
          parsedToolJson = JSON.parse(toolOutputText);
        } catch {
          parsedToolJson = { text: toolOutputText };
        }

        if (tc.name === 'preview_order' && !toolIsError && parsedToolJson && typeof parsedToolJson === 'object') {
          previewCalledThisTurn = true;
          const p = parsedToolJson as {
            confirmation_id?: string;
            total?: number;
            requires_high_value_confirmation?: boolean;
          };
          if (p.confirmation_id && typeof p.total === 'number') {
            latestPreviewInfo = {
              confirmation_id: p.confirmation_id,
              total: p.total,
              requires_high_value_confirmation: Boolean(p.requires_high_value_confirmation),
            };
            session.pending_confirmation = {
              confirmation_id: p.confirmation_id,
              cart_version: 0,
              total: p.total,
              requires_high_value_confirmation: Boolean(p.requires_high_value_confirmation),
              high_value_prompted: false,
              shown_at: new Date(),
            };
          }
        }

        if (tc.name === 'add_to_cart' && !toolIsError) {
          // Cart changed -> clear pending confirmation in session
          session.pending_confirmation = null;
          latestPreviewInfo = null;
        }

        if (tc.name === 'place_order' && !toolIsError) {
          session.pending_confirmation = null;
          latestPreviewInfo = null;
        }

        if (!toolIsError && parsedToolJson && typeof parsedToolJson === 'object') {
          if (tc.name === 'search_restaurants') {
            const rests = (parsedToolJson as {
              restaurants?: Array<{
                id: string;
                name: string;
                is_open: boolean;
                sample_safe_dishes?: Array<{
                  id: string;
                  name: string;
                  price: number;
                  veg_type: 'veg' | 'egg' | 'nonveg';
                  jain_friendly: boolean;
                  spice_level: number;
                  eta_minutes: number;
                }>;
              }>;
            }).restaurants ?? [];
            for (const r of rests) {
              if (!r.is_open) continue;
              for (const d of r.sample_safe_dishes ?? []) {
                if (!suggestedDishesMap.has(d.id) && suggestedDishesMap.size < 6) {
                  suggestedDishesMap.set(d.id, {
                    dish_id: d.id,
                    name: d.name,
                    restaurant_id: r.id,
                    restaurant_name: r.name,
                    price: d.price,
                    veg_type: d.veg_type,
                    jain_friendly: d.jain_friendly,
                    spice_level: d.spice_level,
                    eta_minutes: d.eta_minutes,
                    is_open: r.is_open,
                  });
                }
              }
            }
          } else if (tc.name === 'get_menu') {
            const menuObj = parsedToolJson as {
              restaurant?: { id: string; name: string; is_open: boolean };
              dishes?: Array<{
                id: string;
                name: string;
                price: number;
                veg_type: 'veg' | 'egg' | 'nonveg';
                jain_friendly: boolean;
                spice_level: number;
                eta_minutes: number;
                orderable?: boolean;
              }>;
            };
            if (menuObj.restaurant?.is_open) {
              for (const d of menuObj.dishes ?? []) {
                if (d.orderable !== false && suggestedDishesMap.size < 6) {
                  suggestedDishesMap.set(d.id, {
                    dish_id: d.id,
                    name: d.name,
                    restaurant_id: menuObj.restaurant.id,
                    restaurant_name: menuObj.restaurant.name,
                    price: d.price,
                    veg_type: d.veg_type,
                    jain_friendly: d.jain_friendly,
                    spice_level: d.spice_level,
                    eta_minutes: d.eta_minutes,
                    is_open: menuObj.restaurant.is_open,
                  });
                }
              }
            }
          }
        }

        const trace: AgentToolTrace = {
          name: tc.name,
          summary: summarizeToolResult(tc.name, parsedToolJson, toolIsError),
          status: toolIsError ? 'error' : 'ok',
          arguments: tc.arguments,
        };
        recordedToolCalls.push(trace);
        params.callbacks?.onToolCall?.(trace);

        historyMessages.push({
          role: 'tool',
          tool_call_id: tc.id,
          name: tc.name,
          content: toolOutputText,
        });
      }
    }

    if (!finalReply) {
      finalReply =
        'I have processed your request. Please check your cart or let me know how you would like to proceed.';
    }

    if (session.pending_confirmation?.requires_high_value_confirmation) {
      // Mark high_value_prompted only if the reply actually surfaced the > ₹2,000 warning,
      // or append the explicit warning so the user is always asked about the threshold.
      if (!/2,?000/.test(finalReply)) {
        finalReply += `\n\nNote: Your order total of ₹${session.pending_confirmation.total} exceeds ₹2,000. Please explicitly confirm again if you want me to place this order.`;
      }
      session.pending_confirmation.high_value_prompted = true;
    }

    // Stream final reply in smooth chunks if callback provided
    if (params.callbacks?.onDelta) {
      const words = finalReply.split(/(\s+)/);
      let buffer = '';
      for (const part of words) {
        buffer += part;
        if (buffer.length >= 18) {
          params.callbacks.onDelta(buffer);
          buffer = '';
        }
      }
      if (buffer) params.callbacks.onDelta(buffer);
    }

    session.messages.push(
      { role: 'user', content: params.userMessage, created_at: new Date() },
      {
        role: 'assistant',
        content: finalReply,
        tool_calls: recordedToolCalls.map(({ name, summary, status }) => ({ name, summary, status })),
        created_at: new Date(),
      },
    );
    await session.save();

    return {
      session_id: sessionId,
      reply: finalReply,
      tool_calls: recordedToolCalls,
      suggested_dishes: Array.from(suggestedDishesMap.values()),
      usage: totalUsage.total_tokens ? totalUsage : undefined,
      latency_ms: Math.round(performance.now() - startedAt),
      confirmation_required: latestPreviewInfo,
    };
  } finally {
    try {
      await transport.close();
      await client.close();
    } catch (err) {
      logger.warn('Failed to close MCP client cleanly', {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
}
