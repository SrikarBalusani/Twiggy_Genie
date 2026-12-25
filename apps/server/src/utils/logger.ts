const REDACT_KEYS = new Set([
  'password',
  'password_hash',
  'token',
  'authorization',
  'cookie',
  'jwt_secret',
  'apiKey',
  'api_key',
  'gemini_api_key',
  'openai_api_key',
  'anthropic_api_key',
  'groq_api_key',
  'openrouter_api_key',
  'confirmation_id',
]);

export function redactSensitive(value: unknown): unknown {
  if (typeof value === 'string') {
    if (value.startsWith('Bearer ')) {
      return 'Bearer [REDACTED]';
    }
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(redactSensitive);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      if (REDACT_KEYS.has(k.toLowerCase())) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = redactSensitive(v);
      }
    }
    return out;
  }
  return value;
}

export const logger = {
  info(message: string, meta?: Record<string, unknown>): void {
    const entry = {
      level: 'info',
      ts: new Date().toISOString(),
      message,
      ...(meta ? (redactSensitive(meta) as Record<string, unknown>) : {}),
    };
    console.log(JSON.stringify(entry));
  },
  warn(message: string, meta?: Record<string, unknown>): void {
    const entry = {
      level: 'warn',
      ts: new Date().toISOString(),
      message,
      ...(meta ? (redactSensitive(meta) as Record<string, unknown>) : {}),
    };
    console.warn(JSON.stringify(entry));
  },
  error(message: string, meta?: Record<string, unknown>): void {
    const entry = {
      level: 'error',
      ts: new Date().toISOString(),
      message,
      ...(meta ? (redactSensitive(meta) as Record<string, unknown>) : {}),
    };
    console.error(JSON.stringify(entry));
  },
};
