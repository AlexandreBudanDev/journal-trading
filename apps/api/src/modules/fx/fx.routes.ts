import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { fxRateQuerySchema, fxRateSchema } from '@tj/shared'
import type { FxService } from './fx.service.js'

export const fxRoutes =
  (service: FxService): FastifyPluginAsyncZod =>
  async (app) => {
    app.addHook('onRequest', app.requireAuth)

    app.get(
      '/fx-rates',
      { schema: { querystring: fxRateQuerySchema, response: { 200: fxRateSchema.nullable() } } },
      (request) => service.rateFor(request.query.currency, request.query.date),
    )
  }
