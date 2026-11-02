import { z } from 'zod'

/**
 * Configuration lue une seule fois au démarrage et validée.
 * Échouer tôt avec un message clair vaut mieux qu'une erreur obscure à la première requête.
 */
const booleanFromString = z.enum(['true', 'false']).transform((value) => value === 'true')

/** Une variable vide vaut absente : Docker Compose transmet une chaîne vide si elle n'est pas définie. */
const optionalSecret = z
  .string()
  .optional()
  .transform((value) => value || undefined)

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  API_HOST: z.string().default('0.0.0.0'),
  API_PORT: z.coerce.number().int().positive().default(3001),
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  COOKIE_SECURE: booleanFromString.default(false),
  SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(365).default(30),
  APP_ORIGIN: z.url(),
  /** true derrière Caddy : l'IP réelle (rate limit, logs) vient de X-Forwarded-For. */
  TRUST_PROXY: booleanFromString.default(false),
  // Compte démo Capital.com, source des bougies. Facultatif : sans lui, l'app tourne sans graphique de marché.
  CAPITAL_API_KEY: optionalSecret,
  CAPITAL_IDENTIFIER: optionalSecret,
  CAPITAL_API_PASSWORD: optionalSecret,
})

export type Env = z.infer<typeof envSchema>

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source)
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n')
    throw new Error(`Configuration invalide :\n${details}`)
  }
  if (parsed.data.NODE_ENV === 'production' && !parsed.data.COOKIE_SECURE) {
    throw new Error('COOKIE_SECURE doit valoir true en production (cookies de session sur HTTPS).')
  }
  return parsed.data
}
