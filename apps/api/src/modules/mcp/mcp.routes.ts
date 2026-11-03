import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { tradeReviewSchema } from '@tj/shared'
import { z } from 'zod'
import { UnauthorizedError } from '../../shared/errors.js'
import { currentUser } from '../auth/auth.plugin.js'
import { createMcpServer, type McpServices } from './mcp.server.js'
import type { ApiTokenService } from './mcp.service.js'

/**
 * Point d'entrée MCP, en Streamable HTTP sans état : un serveur par requête, rien en mémoire entre deux appels.
 * Seul un jeton `Bearer` y donne accès, jamais le cookie de session du navigateur.
 */
export const mcpRoutes =
  (tokens: ApiTokenService, services: McpServices): FastifyPluginAsyncZod =>
  async (app) => {
    app.post(
      '/mcp',
      {
        // Avant toute lecture du corps : un anonyme ne doit rien apprendre du serveur.
        onRequest: async (request) => {
          const userId = await tokens.authenticate(request.headers.authorization)
          if (!userId) throw new UnauthorizedError('Jeton MCP absent, invalide ou révoqué.')
          request.mcpUserId = userId
        },
      },
      async (request, reply) => {
        const server = createMcpServer(request.mcpUserId as string, services)
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: undefined,
          // Réponse JSON plutôt qu'un flux : aucun outil n'envoie de résultat partiel.
          enableJsonResponse: true,
        })
        // La réponse est écrite par le transport : Fastify ne doit plus y toucher.
        reply.hijack()
        reply.raw.setHeader('cache-control', 'no-store')
        reply.raw.on('close', () => {
          void transport.close()
          void server.close()
        })
        await server.connect(transport)
        await transport.handleRequest(request.raw, reply.raw, request.body)
      },
    )

    // Sans état : ni flux d'événements à ouvrir (GET), ni session à fermer (DELETE).
    for (const method of ['GET', 'DELETE'] as const) {
      app.route({
        method,
        url: '/mcp',
        handler: (_request, reply) =>
          reply
            .code(405)
            .header('allow', 'POST')
            .send({
              error: {
                code: 'METHOD_NOT_ALLOWED',
                message: 'Serveur MCP sans état : POST uniquement.',
              },
            }),
      })
    }
  }

/** Retours de Claude vus depuis l'app : lecture et suppression, pour garder la main sur ce qu'il a écrit. */
export const tradeReviewRoutes =
  (reviews: McpServices['reviews']): FastifyPluginAsyncZod =>
  async (app) => {
    app.addHook('onRequest', app.requireAuth)
    const params = z.object({ id: z.uuid() })

    app.get(
      '/trades/:id/review',
      { schema: { params, response: { 200: tradeReviewSchema.nullable() } } },
      (request) => reviews.get(currentUser(request).id, request.params.id),
    )
    app.delete('/trades/:id/review', { schema: { params } }, async (request, reply) => {
      await reviews.delete(currentUser(request).id, request.params.id)
      return reply.code(204).send()
    })
  }

declare module 'fastify' {
  interface FastifyRequest {
    /** Utilisateur du jeton MCP, posé par le contrôle d'accès de la route. */
    mcpUserId?: string
  }
}
