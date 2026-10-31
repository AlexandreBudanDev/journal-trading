import type { FastifyInstance } from 'fastify'
import { ForbiddenError } from './errors.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

/**
 * Défense CSRF en profondeur, en plus de SameSite=Strict : une requête d'écriture venant
 * d'un navigateur doit provenir de l'origine du front. Les clients sans en-tête Origin
 * (curl, futur serveur MCP) ne sont pas concernés : ils n'envoient pas de cookie de navigateur.
 */
export function registerOriginGuard(app: FastifyInstance, allowedOrigin: string): void {
  const expected = new URL(allowedOrigin).origin

  app.addHook('onRequest', async (request) => {
    if (SAFE_METHODS.has(request.method)) return
    const origin = request.headers.origin
    if (origin !== undefined && origin !== expected) {
      throw new ForbiddenError('Origine de la requête non autorisée.')
    }
  })
}
