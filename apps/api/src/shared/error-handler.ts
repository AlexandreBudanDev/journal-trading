import type { FastifyError, FastifyInstance } from 'fastify'
import { hasZodFastifySchemaValidationErrors } from 'fastify-type-provider-zod'
import { ZodError } from 'zod'
import type { ApiError } from '@tj/shared'
import { AppError } from './errors.js'

const body = (code: string, message: string, details?: unknown): ApiError => ({
  error: details === undefined ? { code, message } : { code, message, details },
})

/** Traduit toute erreur en réponse au format ApiError, sans jamais exposer de détail interne en 500. */
export function registerErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError, request, reply) => {
    if (error instanceof AppError) {
      return reply.code(error.statusCode).send(body(error.code, error.message, error.details))
    }
    if (hasZodFastifySchemaValidationErrors(error)) {
      return reply.code(400).send(
        body(
          'VALIDATION_ERROR',
          'Requête invalide.',
          error.validation.map((v) => v.params),
        ),
      )
    }
    if (error instanceof ZodError) {
      return reply.code(400).send(body('VALIDATION_ERROR', 'Données invalides.', error.issues))
    }
    if (error.statusCode === 429) {
      return reply
        .code(429)
        .send(body('RATE_LIMITED', 'Trop de tentatives, réessaie dans une minute.'))
    }
    if (error.statusCode && error.statusCode < 500) {
      return reply.code(error.statusCode).send(body('BAD_REQUEST', error.message))
    }

    request.log.error({ err: error }, 'Erreur non gérée')
    return reply.code(500).send(body('INTERNAL_ERROR', 'Erreur interne.'))
  })

  app.setNotFoundHandler((_request, reply) => {
    reply.code(404).send(body('NOT_FOUND', 'Ressource introuvable.'))
  })
}
