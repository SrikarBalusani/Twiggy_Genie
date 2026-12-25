import { getActiveLlmConfig } from '../config/env.js';
import { AppError } from '../utils/errors.js';

export interface LlmToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface LlmToolCall {
  id: string;
  name: string;
  arguments: Record<string, unknown>;
  thought_signature?: string;
}

export type LlmMessage =
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; tool_calls?: LlmToolCall[] }
  | { role: 'tool'; tool_call_id: string; name: string; content: string };

export interface LlmUsage {
  input_tokens?: number;
  output_tokens?: number;
  total_tokens?: number;
  estimated_cost_usd?: number | null;
}

export interface LlmTurnResult {
  content: string;
  tool_calls: LlmToolCall[];
  usage?: LlmUsage;
  provider: string;
  model: string;
}

const GEMINI_ALLOWED_SCHEMA_KEYS = new Set([
  'type',
  'description',
  'enum',
  'properties',
  'required',
  'items',
  'nullable',
]);

function sanitizeSchemaForGemini(schema: unknown): unknown {
  if (Array.isArray(schema)) {
    return schema.map(sanitizeSchemaForGemini);
  }
  if (!schema || typeof schema !== 'object') {
    return schema;
  }
  const obj = schema as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!GEMINI_ALLOWED_SCHEMA_KEYS.has(k)) continue;
    if (k === 'properties' && v && typeof v === 'object') {
      const propsOut: Record<string, unknown> = {};
      for (const [pk, pv] of Object.entries(v as Record<string, unknown>)) {
        propsOut[pk] = sanitizeSchemaForGemini(pv);
      }
      out[k] = propsOut;
    } else if (k === 'items') {
      out[k] = sanitizeSchemaForGemini(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function isLlmConfigured(): boolean {
  const cfg = getActiveLlmConfig();
  return Boolean(cfg.apiKey && cfg.apiKey.trim().length > 0);
}

export async function runLlmTurn(params: {
  systemPrompt: string;
  messages: LlmMessage[];
  tools: LlmToolDefinition[];
  signal?: AbortSignal;
}): Promise<LlmTurnResult> {
  const cfg = getActiveLlmConfig();
  if (!cfg.apiKey) {
    throw new AppError(
      503,
      'LLM_NOT_CONFIGURED',
      `Runtime LLM API key for provider "${cfg.provider}" is not configured on the server.`,
    );
  }

  switch (cfg.provider) {
    case 'gemini':
      return callGemini(cfg.apiKey, cfg.model, params);
    case 'anthropic':
      return callAnthropic(cfg.apiKey, cfg.model, params);
    case 'groq':
      return callOpenAICompatible(
        'https://api.groq.com/openai/v1/chat/completions',
        cfg.apiKey,
        cfg.model,
        'groq',
        params,
      );
    case 'openrouter':
      return callOpenAICompatible(
        'https://openrouter.ai/api/v1/chat/completions',
        cfg.apiKey,
        cfg.model,
        'openrouter',
        params,
      );
    case 'openai':
    default:
      return callOpenAICompatible(
        'https://api.openai.com/v1/chat/completions',
        cfg.apiKey,
        cfg.model,
        'openai',
        params,
      );
  }
}

async function callOpenAICompatible(
  url: string,
  apiKey: string,
  model: string,
  provider: string,
  params: {
    systemPrompt: string;
    messages: LlmMessage[];
    tools: LlmToolDefinition[];
    signal?: AbortSignal;
  },
): Promise<LlmTurnResult> {
  const formattedMessages: Array<Record<string, unknown>> = [
    { role: 'system', content: params.systemPrompt },
  ];

  for (const m of params.messages) {
    if (m.role === 'user') {
      formattedMessages.push({ role: 'user', content: m.content });
    } else if (m.role === 'assistant') {
      const msg: Record<string, unknown> = {
        role: 'assistant',
        content: m.content || null,
      };
      if (m.tool_calls && m.tool_calls.length > 0) {
        msg.tool_calls = m.tool_calls.map((tc) => ({
          id: tc.id,
          type: 'function',
          function: {
            name: tc.name,
            arguments: JSON.stringify(tc.arguments),
          },
        }));
      }
      formattedMessages.push(msg);
    } else if (m.role === 'tool') {
      formattedMessages.push({
        role: 'tool',
        tool_call_id: m.tool_call_id,
        content: m.content,
      });
    }
  }

  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.2,
      messages: formattedMessages,
      tools: params.tools.map((t) => ({
        type: 'function',
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      })),
      tool_choice: 'auto',
    }),
    signal: params.signal,
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new AppError(502, 'LLM_PROVIDER_ERROR', `${provider} API error (${resp.status}): ${errText.slice(0, 300)}`);
  }

  const data = (await resp.json()) as {
    choices?: Array<{
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id: string;
          function: { name: string; arguments: string };
        }>;
      };
    }>;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
    };
  };

  const choice = data.choices?.[0]?.message;
  const toolCalls: LlmToolCall[] = (choice?.tool_calls ?? []).map((tc) => {
    let parsedArgs: Record<string, unknown> = {};
    try {
      parsedArgs = JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>;
    } catch {
      parsedArgs = {};
    }
    return {
      id: tc.id,
      name: tc.function.name,
      arguments: parsedArgs,
    };
  });

  return {
    content: choice?.content ?? '',
    tool_calls: toolCalls,
    usage: data.usage
      ? {
          input_tokens: data.usage.prompt_tokens,
          output_tokens: data.usage.completion_tokens,
          total_tokens: data.usage.total_tokens,
          estimated_cost_usd: null,
        }
      : undefined,
    provider,
    model,
  };
}

async function callAnthropic(
  apiKey: string,
  model: string,
  params: {
    systemPrompt: string;
    messages: LlmMessage[];
    tools: LlmToolDefinition[];
    signal?: AbortSignal;
  },
): Promise<LlmTurnResult> {
  const formattedMessages: Array<{ role: 'user' | 'assistant'; content: unknown }> = [];

  for (const m of params.messages) {
    if (m.role === 'user') {
      formattedMessages.push({ role: 'user', content: m.content });
    } else if (m.role === 'assistant') {
      const blocks: Array<Record<string, unknown>> = [];
      if (m.content) blocks.push({ type: 'text', text: m.content });
      for (const tc of m.tool_calls ?? []) {
        blocks.push({
          type: 'tool_use',
          id: tc.id,
          name: tc.name,
          input: tc.arguments,
        });
      }
      formattedMessages.push({ role: 'assistant', content: blocks });
    } else if (m.role === 'tool') {
      const prev = formattedMessages[formattedMessages.length - 1];
      const toolResultBlock = {
        type: 'tool_result',
        tool_use_id: m.tool_call_id,
        content: m.content,
      };
      if (prev && prev.role === 'user' && Array.isArray(prev.content)) {
        (prev.content as unknown[]).push(toolResultBlock);
      } else {
        formattedMessages.push({ role: 'user', content: [toolResultBlock] });
      }
    }
  }

  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model,
      max_tokens: 1500,
      temperature: 0.2,
      system: params.systemPrompt,
      messages: formattedMessages,
      tools: params.tools.map((t) => ({
        name: t.name,
        description: t.description,
        input_schema: t.parameters,
      })),
    }),
    signal: params.signal,
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new AppError(502, 'LLM_PROVIDER_ERROR', `Anthropic API error (${resp.status}): ${errText.slice(0, 300)}`);
  }

  const data = (await resp.json()) as {
    content?: Array<
      | { type: 'text'; text: string }
      | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
    >;
    usage?: { input_tokens?: number; output_tokens?: number };
  };

  let textOut = '';
  const toolCalls: LlmToolCall[] = [];
  for (const block of data.content ?? []) {
    if (block.type === 'text') textOut += block.text;
    if (block.type === 'tool_use') {
      toolCalls.push({
        id: block.id,
        name: block.name,
        arguments: block.input ?? {},
      });
    }
  }

  return {
    content: textOut,
    tool_calls: toolCalls,
    usage: data.usage
      ? {
          input_tokens: data.usage.input_tokens,
          output_tokens: data.usage.output_tokens,
          total_tokens: (data.usage.input_tokens ?? 0) + (data.usage.output_tokens ?? 0),
          estimated_cost_usd: null,
        }
      : undefined,
    provider: 'anthropic',
    model,
  };
}

async function callGemini(
  apiKey: string,
  model: string,
  params: {
    systemPrompt: string;
    messages: LlmMessage[];
    tools: LlmToolDefinition[];
    signal?: AbortSignal;
  },
): Promise<LlmTurnResult> {
  const contents: Array<{ role: 'user' | 'model'; parts: Array<Record<string, unknown>> }> = [];

  for (const m of params.messages) {
    if (m.role === 'user') {
      contents.push({ role: 'user', parts: [{ text: m.content }] });
    } else if (m.role === 'assistant') {
      const parts: Array<Record<string, unknown>> = [];
      if (m.content) parts.push({ text: m.content });
      for (const tc of m.tool_calls ?? []) {
        const part: Record<string, unknown> = {
          functionCall: {
            name: tc.name,
            args: tc.arguments,
          },
        };
        if (tc.thought_signature) {
          part.thoughtSignature = tc.thought_signature;
        }
        parts.push(part);
      }
      contents.push({ role: 'model', parts });
    } else if (m.role === 'tool') {
      let parsedResponse: unknown;
      try {
        parsedResponse = JSON.parse(m.content);
      } catch {
        parsedResponse = { text: m.content };
      }
      const prev = contents[contents.length - 1];
      const fnRespPart = {
        functionResponse: {
          name: m.name,
          response: { result: parsedResponse },
        },
      };
      if (prev && prev.role === 'user' && prev.parts.some((p) => 'functionResponse' in p)) {
        prev.parts.push(fnRespPart);
      } else {
        contents.push({ role: 'user', parts: [fnRespPart] });
      }
    }
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const payload = JSON.stringify({
    systemInstruction: {
      parts: [{ text: params.systemPrompt }],
    },
    contents,
    tools: [
      {
        functionDeclarations: params.tools.map((t) => ({
          name: t.name,
          description: t.description,
          parameters: sanitizeSchemaForGemini(t.parameters),
        })),
      },
    ],
    generationConfig: {
      temperature: 0.2,
    },
  });

  let resp: Response | null = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    resp = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      signal: params.signal,
    });
    if (resp.status !== 429 && resp.status !== 503) break;
    await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
  }

  if (!resp || !resp.ok) {
    const errText = resp ? await resp.text() : 'No response';
    throw new AppError(502, 'LLM_PROVIDER_ERROR', `Gemini API error (${resp?.status ?? 0}): ${errText.slice(0, 300)}`);
  }

  const data = (await resp.json()) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{
          text?: string;
          thoughtSignature?: string;
          functionCall?: { name: string; args?: Record<string, unknown> };
        }>;
      };
    }>;
    usageMetadata?: {
      promptTokenCount?: number;
      candidatesTokenCount?: number;
      totalTokenCount?: number;
    };
  };

  const parts = data.candidates?.[0]?.content?.parts ?? [];
  let textOut = '';
  const toolCalls: LlmToolCall[] = [];

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    if (p.text) textOut += p.text;
    if (p.functionCall) {
      toolCalls.push({
        id: `gemini_${Date.now()}_${i}`,
        name: p.functionCall.name,
        arguments: p.functionCall.args ?? {},
        ...(p.thoughtSignature ? { thought_signature: p.thoughtSignature } : {}),
      });
    }
  }

  return {
    content: textOut,
    tool_calls: toolCalls,
    usage: data.usageMetadata
      ? {
          input_tokens: data.usageMetadata.promptTokenCount,
          output_tokens: data.usageMetadata.candidatesTokenCount,
          total_tokens: data.usageMetadata.totalTokenCount,
          estimated_cost_usd: null,
        }
      : undefined,
    provider: 'gemini',
    model,
  };
}
