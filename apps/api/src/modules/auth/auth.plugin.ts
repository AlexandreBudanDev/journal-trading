import fp from 'fastify-plugin'
import type { FastifyReply, FastifyRequest } from 'fastify'
import type { PublicUser } from '@tj/shared'
import { UnauthorizedError } from '../../shared/errors.js'
import type { AuthService } from './auth.service.js'

declare module 'fastify' {
  interface FastifyRequest {
    /** Utilisateur authentifié, résolu depuis le cookie de session (null si anonyme). */
    user: PublicUser | null
  }
  interface FastifyInstance {
    authService: AuthService
    /** preHandler à poser sur toute route privée. */
    requireAuth: (request: FastifyRequest, reply: FastifyReply) => Promise<void>
    sessionCookie: SessionCookieSettings
  }
}

/** Utilisateur courant d'une route protégée par `requireAuth`, typé non nul sans assertion. */
export function currentUser(request: FastifyRequest): PublicUser {
  if (!request.user) throw new UnauthorizedError()
  return request.user
}

export interface SessionCookieSettings {
  name: string
  secure: boolean
}

export interface AuthPluginOptions {
  authService: AuthService
  cookieSecure: boolean
}

/**
 * Résout la session à chaque requête et expose `requireAuth`.
 * En HTTPS, le préfixe `__Host-` impose Secure + Path=/ + aucun Domain : le cookie ne fuit vers aucun sous-domaine.
 */
export const authPlugin = fp<AuthPluginOptions>(
  async (app, { authService, cookieSecure }) => {
    const sessionCookie: SessionCookieSettings = {
      name: cookieSecure ? '__Host-tj_session' : 'tj_session',
      secure: cookieSecure,
    }

    app.decorate('authService', authService)
    app.decorate('sessionCookie', sessionCookie)
    app.decorateRequest('user', null)

    app.addHook('onRequest', async (request) => {
      const token = request.cookies[sessionCookie.name]
      request.user = token ? ((await authService.resolveSession(token)) ?? null) : null
    })

    app.decorate('requireAuth', async (request: FastifyRequest) => {
      if (!request.user) throw new UnauthorizedError()
    })
  },
  { name: 'auth', dependencies: ['@fastify/cookie'] },
)
