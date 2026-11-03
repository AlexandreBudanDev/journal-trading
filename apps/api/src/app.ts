import Fastify, { type FastifyInstance } from 'fastify'
import cookie from '@fastify/cookie'
import helmet from '@fastify/helmet'
import rateLimit from '@fastify/rate-limit'
import {
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from 'fastify-type-provider-zod'
import type { Env } from './config/env.js'
import type { Database } from './db/client.js'
import { AuthRepository } from './modules/auth/auth.repository.js'
import { authPlugin } from './modules/auth/auth.plugin.js'
import { authRoutes } from './modules/auth/auth.routes.js'
import { AuthService } from './modules/auth/auth.service.js'
import { fetchEcbRates, type FxProvider } from './modules/fx/ecb.js'
import { createCapitalProvider, type CandleProvider } from './modules/market/capital.js'
import { MarketRepository } from './modules/market/market.repository.js'
import { marketRoutes } from './modules/market/market.routes.js'
import { MarketService } from './modules/market/market.service.js'
import { McpRepository } from './modules/mcp/mcp.repository.js'
import { mcpRoutes, tradeReviewRoutes } from './modules/mcp/mcp.routes.js'
import { ApiTokenService, TradeReviewService } from './modules/mcp/mcp.service.js'
import { FxRepository } from './modules/fx/fx.repository.js'
import { fxRoutes } from './modules/fx/fx.routes.js'
import { FxService } from './modules/fx/fx.service.js'
import { healthRoutes } from './modules/health/health.routes.js'
import { JournalRepository } from './modules/journal/journal.repository.js'
import { journalRoutes } from './modules/journal/journal.routes.js'
import { JournalService } from './modules/journal/journal.service.js'
import { ProfileRepository } from './modules/profile/profile.repository.js'
import { profileRoutes } from './modules/profile/profile.routes.js'
import { ProfileService } from './modules/profile/profile.service.js'
import { ReferentialsRepository } from './modules/referentials/referentials.repository.js'
import { referentialsRoutes } from './modules/referentials/referentials.routes.js'
import { ReferentialsService } from './modules/referentials/referentials.service.js'
import { registerErrorHandler } from './shared/error-handler.js'
import { registerOriginGuard } from './shared/origin-guard.js'

export interface AppDependencies {
  env: Env
  db: Database
  /** Remplacée dans les tests : aucun appel réseau vers la BCE. */
  fxProvider?: FxProvider
  /** Idem pour Capital.com. Par défaut, déduite de l'environnement : absente sans identifiants. */
  candleProvider?: CandleProvider
}

/**
 * Assemble l'application sans l'écouter sur un port : les tests l'utilisent via `app.inject()`.
 * L'ordre compte : sécurité (helmet, rate limit, origine) → cookies/session → routes.
 */
export async function buildApp({
  env,
  db,
  fxProvider = fetchEcbRates,
  candleProvider = createCapitalProvider(env),
}: AppDependencies): Promise<FastifyInstance> {
  // 1. Instance et validation Zod
  const app = Fastify({
    logger:
      env.NODE_ENV === 'test'
        ? false
        : {
            level: env.LOG_LEVEL,
            // Jamais de cookie ni de mot de passe dans les logs.
            redact: [
              'req.headers.cookie',
              'req.headers.authorization',
              'req.body.password',
              'res.headers["set-cookie"]',
            ],
          },
    trustProxy: env.TRUST_PROXY,
  }).withTypeProvider<ZodTypeProvider>()
  app.setValidatorCompiler(validatorCompiler)
  app.setSerializerCompiler(serializerCompiler)

  // 2. Sécurité transverse
  // CSP désactivée : l'API ne sert que du JSON ; le front a sa propre politique (Caddy).
  await app.register(helmet, { contentSecurityPolicy: false })
  await app.register(rateLimit, { max: 300, timeWindow: '1 minute' })
  // Données privées : jamais en cache. Le cache du navigateur faisait aussi attendre 20 s une requête
  // quand une précédente vers la même adresse restait inachevée (verrou de cache de Chromium).
  app.addHook('onRequest', async (_request, reply) => {
    reply.header('cache-control', 'no-store')
  })
  registerOriginGuard(app, env.APP_ORIGIN)
  registerErrorHandler(app)

  // 3. Session
  await app.register(cookie)
  const authService = new AuthService(new AuthRepository(db), {
    sessionTtlDays: env.SESSION_TTL_DAYS,
  })
  await app.register(authPlugin, { authService, cookieSecure: env.COOKIE_SECURE })

  // 4. Routes métier
  const fxService = new FxService(new FxRepository(db), fxProvider)
  await app.register(
    async (api) => {
      await api.register(healthRoutes(db))
      await api.register(authRoutes, { prefix: '/auth' })
      const referentialsService = new ReferentialsService(new ReferentialsRepository(db), fxService)
      await api.register(referentialsRoutes(referentialsService))
      const journalService = new JournalService(new JournalRepository(db), fxService)
      await api.register(journalRoutes(journalService))
      await api.register(fxRoutes(fxService))
      // Messages sans secret : seulement le statut HTTP de la source (voir capital.ts).
      const marketService = new MarketService(new MarketRepository(db), candleProvider, (error) =>
        app.log.warn({ err: error }, 'Source de bougies indisponible'),
      )
      await api.register(marketRoutes(marketService, journalService))
      const mcpRepository = new McpRepository(db)
      const reviewService = new TradeReviewService(mcpRepository)
      await api.register(tradeReviewRoutes(reviewService))
      await api.register(
        mcpRoutes(new ApiTokenService(mcpRepository), {
          journal: journalService,
          referentials: referentialsService,
          market: marketService,
          reviews: reviewService,
        }),
      )
      await api.register(profileRoutes(new ProfileService(new ProfileRepository(db))), {
        prefix: '/profile',
      })
    },
    { prefix: '/api' },
  )

  return app
}
