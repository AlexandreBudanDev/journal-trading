import { z } from 'zod'

/** Format unique des erreurs renvoyées par l'API, consommé tel quel par le front. */
export const apiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
})
export type ApiError = z.infer<typeof apiErrorSchema>
