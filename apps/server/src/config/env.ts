import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Load root .env if present
dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
dotenv.config();

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  MONGODB_URI: z.string().optional().default(''),
  USE_INMEMORY_DB: z.string().optional().default('false'),
  JWT_SECRET: z.string().min(8).default('dev-insecure-jwt-secret-change-in-prod'),
  FRONTEND_URL: z.string().default('http://localhost:5173'),
  // Render sets RENDER_EXTERNAL_URL to the service's real public address.
  PUBLIC_API_BASE_URL: z.string().default(process.env.RENDER_EXTERNAL_URL ?? 'http://localhost:3000'),
  LLM_PROVIDER: z
    .enum(['gemini', 'openai', 'anthropic', 'groq', 'openrouter'])
    .default('gemini'),
  GEMINI_API_KEY: z.string().optional().default(''),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  OPENAI_API_KEY: z.string().optional().default(''),
  OPENAI_MODEL: z.string().default('gpt-4o-mini'),
  ANTHROPIC_API_KEY: z.string().optional().default(''),
  ANTHROPIC_MODEL: z.string().default('claude-sonnet-4-20250514'),
  GROQ_API_KEY: z.string().optional().default(''),
  GROQ_MODEL: z.string().default('llama-3.3-70b-versatile'),
  OPENROUTER_API_KEY: z.string().optional().default(''),
  OPENROUTER_MODEL: z.string().default('google/gemini-2.5-flash'),
});

export type AppEnv = z.infer<typeof EnvSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;
  const parsed = EnvSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
  }
  if (
    parsed.data.NODE_ENV === 'production' &&
    parsed.data.JWT_SECRET === 'dev-insecure-jwt-secret-change-in-prod'
  ) {
    throw new Error('JWT_SECRET must be set in production');
  }
  cachedEnv = parsed.data;
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}

export function getActiveLlmConfig(env: AppEnv = getEnv()): {
  provider: AppEnv['LLM_PROVIDER'];
  apiKey: string;
  model: string;
} {
  switch (env.LLM_PROVIDER) {
    case 'anthropic':
      return { provider: 'anthropic', apiKey: env.ANTHROPIC_API_KEY, model: env.ANTHROPIC_MODEL };
    case 'openai':
      return { provider: 'openai', apiKey: env.OPENAI_API_KEY, model: env.OPENAI_MODEL };
    case 'groq':
      return { provider: 'groq', apiKey: env.GROQ_API_KEY, model: env.GROQ_MODEL };
    case 'openrouter':
      return { provider: 'openrouter', apiKey: env.OPENROUTER_API_KEY, model: env.OPENROUTER_MODEL };
    case 'gemini':
    default:
      return { provider: 'gemini', apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL };
  }
}
