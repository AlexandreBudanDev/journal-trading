import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import {
  instrumentInputSchema,
  instrumentSchema,
  instrumentUpdateSchema,
  labelInputSchema,
  labelItemSchema,
  labelUpdateSchema,
  referentialsSchema,
} from '@tj/shared'
import { z } from 'zod'
import { currentUser } from '../auth/auth.plugin.js'
import type { LabelKind } from './referentials.repository.js'
import type { ReferentialsService } from './referentials.service.js'

const idParams = z.object({ id: z.uuid() })

export const referentialsRoutes =
  (service: ReferentialsService): FastifyPluginAsyncZod =>
  async (app) => {
    // onRequest et non preHandler : l'authentification passe AVANT la validation, sinon un visiteur
    // anonyme recevrait des erreurs 400 détaillées (et découvrirait les règles de l'API).
    app.addHook('onRequest', app.requireAuth)

    app.get('/referentials', { schema: { response: { 200: referentialsSchema } } }, (request) =>
      service.list(currentUser(request).id),
    )

    app.post(
      '/instruments',
      { schema: { body: instrumentInputSchema, response: { 201: instrumentSchema } } },
      async (request, reply) =>
        reply.code(201).send(await service.createInstrument(currentUser(request).id, request.body)),
    )

    app.patch(
      '/instruments/:id',
      {
        schema: {
          params: idParams,
          body: instrumentUpdateSchema,
          response: { 200: instrumentSchema },
        },
      },
      (request) =>
        service.updateInstrument(currentUser(request).id, request.params.id, request.body),
    )

    // Setups et émotions : routes identiques, une seule déclaration.
    for (const kind of ['setups', 'emotions'] as const satisfies readonly LabelKind[]) {
      app.post(
        `/${kind}`,
        { schema: { body: labelInputSchema, response: { 201: labelItemSchema } } },
        async (request, reply) =>
          reply
            .code(201)
            .send(await service.createLabel(currentUser(request).id, kind, request.body)),
      )
      app.patch(
        `/${kind}/:id`,
        {
          schema: { params: idParams, body: labelUpdateSchema, response: { 200: labelItemSchema } },
        },
        (request) =>
          service.updateLabel(currentUser(request).id, kind, request.params.id, request.body),
      )
    }
  }
