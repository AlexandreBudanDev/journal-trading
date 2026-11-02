import type { FastifyRequest } from 'fastify'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import {
  accountSecuritySchema,
  changeEmailSchema,
  changePasswordSchema,
  publicUserSchema,
  updateProfileSchema,
  userPreferencesSchema,
} from '@tj/shared'
import { z } from 'zod'
import { UnauthorizedError } from '../../shared/errors.js'
import { currentUser } from '../auth/auth.plugin.js'
import type { ProfileService } from './profile.service.js'

/** Même plafond que la connexion : ces routes testent un mot de passe, donc s'attaquent pareil. */
const PASSWORD_RATE_LIMIT = { max: 5, timeWindow: '1 minute' } as const

const userResponse = { 200: z.object({ user: publicUserSchema }) }

export const profileRoutes =
  (service: ProfileService): FastifyPluginAsyncZod =>
  async (app) => {
    app.addHook('onRequest', app.requireAuth)

    /** Jeton de cette session : présent, puisque requireAuth vient de le résoudre. */
    const sessionToken = (request: FastifyRequest): string => {
      const token = request.cookies[app.sessionCookie.name]
      if (!token) throw new UnauthorizedError()
      return token
    }

    app.patch(
      '/',
      { schema: { body: updateProfileSchema, response: userResponse } },
      async (request) => ({
        user: await service.updateProfile(currentUser(request).id, request.body),
      }),
    )

    app.put(
      '/preferences',
      { schema: { body: userPreferencesSchema, response: userResponse } },
      async (request) => ({
        user: await service.savePreferences(currentUser(request).id, request.body),
      }),
    )

    app.post(
      '/email',
      {
        config: { rateLimit: PASSWORD_RATE_LIMIT },
        schema: { body: changeEmailSchema, response: userResponse },
      },
      async (request) => ({
        user: await service.changeEmail(currentUser(request).id, request.body),
      }),
    )

    app.post(
      '/password',
      {
        config: { rateLimit: PASSWORD_RATE_LIMIT },
        schema: { body: changePasswordSchema, response: { 204: z.null() } },
      },
      async (request, reply) => {
        await service.changePassword(currentUser(request).id, sessionToken(request), request.body)
        return reply.code(204).send(null)
      },
    )

    app.get('/security', { schema: { response: { 200: accountSecuritySchema } } }, (request) =>
      service.security(currentUser(request).id, sessionToken(request)),
    )

    app.delete(
      '/sessions',
      { schema: { response: { 200: z.object({ revoked: z.number().int() }) } } },
      async (request) => ({
        revoked: await service.revokeOtherSessions(currentUser(request).id, sessionToken(request)),
      }),
    )
  }
