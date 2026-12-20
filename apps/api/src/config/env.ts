import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.string().default('development'),
  PORT: z.coerce.number().default(3001),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL é obrigatória'),
  DATABASE_SSL: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),
  JWT_SECRET: z.string().min(8, 'JWT_SECRET muito curto'),
  CORS_ORIGINS: z.string().default('http://localhost:3000'),
  AI_PROVIDER: z.enum(['mock', 'gemini', 'vertex']).default('mock'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-2.5-flash'),
  GOOGLE_CLOUD_PROJECT: z.string().optional(),
  GOOGLE_CLOUD_LOCATION: z.string().default('us-central1'),
  AI_MOCK_LATENCY_MS: z.coerce.number().default(5500),
  AI_TIMEOUT_MS: z.coerce.number().default(20000),
});

export type Env = z.infer<typeof schema>;

let cache: Env | null = null;

/** Valida variáveis de ambiente no boot: falha rápido em configuração inválida. */
export function env(): Env {
  if (!cache) {
    const parsed = schema.safeParse(process.env);
    if (!parsed.success) {
      const msgs = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      throw new Error(`Configuração inválida: ${msgs}`);
    }
    if (parsed.data.AI_PROVIDER === 'gemini' && !parsed.data.GEMINI_API_KEY) {
      throw new Error('AI_PROVIDER=gemini exige GEMINI_API_KEY');
    }
    cache = parsed.data;
  }
  return cache;
}
