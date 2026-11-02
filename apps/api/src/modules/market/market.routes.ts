import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { tradeCandlesSchema } from '@tj/shared'
import { z } from 'zod'
import { currentUser } from '../auth/auth.plugin.js'
import type { MarketService } from './market.service.js'

export const marketRoutes =
  (service: MarketService): FastifyPluginAsyncZod =>
  async (app) => {
    app.addHook('onRequest', app.requireAuth)

    app.get(
      '/trades/:id/candles',
      {
        schema: {
          params: z.object({ id: z.uuid() }),
          response: { 200: tradeCandlesSchema },
        },
      },
      (request) => service.tradeCandles(currentUser(request).id, request.params.id),
    )
  }
