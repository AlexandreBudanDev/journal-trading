import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import {
  dayListItemSchema,
  dayViewSchema,
  journalPageSchema,
  journalQuerySchema,
  sessionDateSchema,
  statisticsQuerySchema,
  statisticsSchema,
  tradeInputSchema,
  tradeSchema,
  tradeUpdateSchema,
  tradingDayInputSchema,
} from '@tj/shared'
import { z } from 'zod'
import { currentUser } from '../auth/auth.plugin.js'
import type { JournalService } from './journal.service.js'

const DEFAULT_HISTORY_DAYS = 90
const isoDay = (date: Date): string => date.toISOString().slice(0, 10)

export const journalRoutes =
  (service: JournalService): FastifyPluginAsyncZod =>
  async (app) => {
    // onRequest et non preHandler : l'authentification passe AVANT la validation, sinon un visiteur
    // anonyme recevrait des erreurs 400 détaillées (et découvrirait les règles de l'API).
    app.addHook('onRequest', app.requireAuth)

    app.get(
      '/days',
      {
        schema: {
          querystring: z.object({
            from: sessionDateSchema.optional(),
            to: sessionDateSchema.optional(),
          }),
          response: { 200: z.array(dayListItemSchema) },
        },
      },
      (request) => {
        const to = request.query.to ?? isoDay(new Date())
        const from =
          request.query.from ?? isoDay(new Date(Date.parse(to) - DEFAULT_HISTORY_DAYS * 86_400_000))
        return service.listDays(currentUser(request).id, from, to)
      },
    )

    app.get(
      '/journal',
      { schema: { querystring: journalQuerySchema, response: { 200: journalPageSchema } } },
      (request) => service.journal(currentUser(request).id, request.query),
    )

    app.get(
      '/stats',
      { schema: { querystring: statisticsQuerySchema, response: { 200: statisticsSchema } } },
      (request) => service.statistics(currentUser(request).id, request.query),
    )

    const dateParams = z.object({ date: sessionDateSchema })

    app.get(
      '/days/:date',
      { schema: { params: dateParams, response: { 200: dayViewSchema } } },
      (request) => service.getDay(currentUser(request).id, request.params.date),
    )

    app.put(
      '/days/:date',
      {
        schema: {
          params: dateParams,
          body: tradingDayInputSchema,
          response: { 200: dayViewSchema },
        },
      },
      (request) => service.saveDay(currentUser(request).id, request.params.date, request.body),
    )

    app.post(
      '/trades',
      { schema: { body: tradeInputSchema, response: { 201: tradeSchema } } },
      async (request, reply) =>
        reply.code(201).send(await service.createTrade(currentUser(request).id, request.body)),
    )

    const idParams = z.object({ id: z.uuid() })

    app.patch(
      '/trades/:id',
      { schema: { params: idParams, body: tradeUpdateSchema, response: { 200: tradeSchema } } },
      (request) => service.updateTrade(currentUser(request).id, request.params.id, request.body),
    )

    app.delete(
      '/trades/:id',
      { schema: { params: idParams, response: { 204: z.null() } } },
      async (request, reply) => {
        await service.deleteTrade(currentUser(request).id, request.params.id)
        return reply.code(204).send(null)
      },
    )
  }
