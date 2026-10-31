import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { loginBodySchema, publicUserSchema } from '@tj/shared'
import { z } from 'zod'
import { currentUser } from './auth.plugin.js'

const LOGIN_RATE_LIMIT = { max: 5, timeWindow: '1 minute' } as const

export const authRoutes: FastifyPluginAsyncZod = async (app) => {
  const { name: cookieName, secure } = app.sessionCookie

  app.post(
    '/login',
    {
      config: { rateLimit: LOGIN_RATE_LIMIT },
      schema: { body: loginBodySchema, response: { 200: z.object({ user: publicUserSchema }) } },
    },
    async (request, reply) => {
      const { token, expiresAt, user } = await app.authService.login(
        request.body.email,
        request.body.password,
      )
      reply.setCookie(cookieName, token, {
        httpOnly: true,
        secure,
        sameSite: 'strict',
        path: '/',
        expires: expiresAt,
      })
      return { user }
    },
  )

  app.post('/logout', { schema: { response: { 204: z.null() } } }, async (request, reply) => {
    const token = request.cookies[cookieName]
    if (token) await app.authService.logout(token)
    reply.clearCookie(cookieName, { path: '/', secure, httpOnly: true, sameSite: 'strict' })
    return reply.code(204).send(null)
  })

  app.get(
    '/me',
    {
      preHandler: app.requireAuth,
      schema: { response: { 200: z.object({ user: publicUserSchema }) } },
    },
    async (request) => ({ user: currentUser(request) }),
  )
}
