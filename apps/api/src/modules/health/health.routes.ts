import { sql } from 'drizzle-orm'
import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod'
import { z } from 'zod'
import type { Database } from '../../db/client.js'

/** Sonde utilisée par Docker (healthcheck) et la supervision : vérifie aussi l'accès à la base. */
export const healthRoutes =
  (db: Database): FastifyPluginAsyncZod =>
  async (app) => {
    app.get(
      '/health',
      {
        config: { rateLimit: false },
        schema: { response: { 200: z.object({ status: z.literal('ok') }) } },
      },
      async () => {
        await db.execute(sql`select 1`)
        return { status: 'ok' as const }
      },
    )
  }
