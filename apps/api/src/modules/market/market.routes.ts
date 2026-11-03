import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { marketReviewQuerySchema, marketReviewSchema, tradeCandlesSchema } from '@tj/shared'
import { z } from 'zod'
import { currentUser } from '../auth/auth.plugin.js'
import type { JournalService } from '../journal/journal.service.js'
import type { MarketService } from './market.service.js'

export const marketRoutes =
  (service: MarketService, journal: JournalService): FastifyPluginAsyncZod =>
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

    app.get(
      '/stats/market',
      { schema: { querystring: marketReviewQuerySchema, response: { 200: marketReviewSchema } } },
      async (request) => {
        const userId = currentUser(request).id
        return service.review(userId, await journal.filteredTrades(userId, request.query))
      },
    )
  }
