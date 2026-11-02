import { z } from 'zod'
import { userPreferencesSchema } from './preferences.js'

export const loginBodySchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(1).max(256),
})
export type LoginBody = z.infer<typeof loginBodySchema>

export const publicUserSchema = z.object({
  id: z.uuid(),
  email: z.email(),
  displayName: z.string().nullable(),
  preferences: userPreferencesSchema,
})
export type PublicUser = z.infer<typeof publicUserSchema>

/** Politique de mot de passe, à la création du compte (CLI) comme à son changement. */
export const newPasswordSchema = z
  .string()
  .min(12, 'Au moins 12 caractères.')
  .max(256, 'Au plus 256 caractères.')

export const updateProfileSchema = z.object({
  /** Vide : le nom est retiré et l'app revient à l'e-mail. */
  displayName: z.string().trim().max(60, 'Au plus 60 caractères.').nullable(),
})
export type UpdateProfile = z.infer<typeof updateProfileSchema>

const currentPasswordSchema = z.string().min(1, 'Mot de passe actuel requis.').max(256)

export const changeEmailSchema = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email('E-mail invalide.').max(254)),
  currentPassword: currentPasswordSchema,
})
export type ChangeEmail = z.infer<typeof changeEmailSchema>

export const changePasswordSchema = z.object({
  currentPassword: currentPasswordSchema,
  newPassword: newPasswordSchema,
})
export type ChangePassword = z.infer<typeof changePasswordSchema>

export const accountSecuritySchema = z.object({
  createdAt: z.iso.datetime(),
  passwordChangedAt: z.iso.datetime().nullable(),
  /** Sessions encore valides, hors celle de cette requête. */
  otherSessions: z.number().int().nonnegative(),
})
export type AccountSecurity = z.infer<typeof accountSecuritySchema>
