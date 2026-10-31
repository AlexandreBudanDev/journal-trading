import { z } from 'zod'

export const loginBodySchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(1).max(256),
})
export type LoginBody = z.infer<typeof loginBodySchema>

export const publicUserSchema = z.object({
  id: z.uuid(),
  email: z.email(),
})
export type PublicUser = z.infer<typeof publicUserSchema>

/** Politique de mot de passe appliquée à la création du compte (CLI). */
export const newPasswordSchema = z
  .string()
  .min(12, 'Au moins 12 caractères.')
  .max(256, 'Au plus 256 caractères.')
