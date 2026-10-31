import { z } from 'zod'

/**
 * Référentiels de l'utilisateur : actifs (avec valeur du point), setups, émotions.
 * Une valeur utilisée par un trade n'est jamais supprimée : elle est désactivée (`isActive: false`).
 */

const label = z.string().trim().min(1, 'Obligatoire.').max(50, '50 caractères maximum.')

export const instrumentInputSchema = z.object({
  /** Symbole tel qu'affiché chez le courtier (FRA40, EURUSD…), stocké en majuscules. */
  symbol: z
    .string()
    .trim()
    .min(1, 'Obligatoire.')
    .max(32, '32 caractères maximum.')
    .transform((value) => value.toUpperCase()),
  name: z.string().trim().max(100).nullish(),
  /** Valeur d'un point pour 1 unité, dans la devise du compte. */
  pointValue: z.number().positive('Doit être positive.').max(1_000_000).default(1),
})
export type InstrumentInput = z.input<typeof instrumentInputSchema>

export const instrumentUpdateSchema = instrumentInputSchema
  .partial()
  .extend({ isActive: z.boolean().optional() })
export type InstrumentUpdate = z.input<typeof instrumentUpdateSchema>

export const instrumentSchema = z.object({
  id: z.uuid(),
  symbol: z.string(),
  name: z.string().nullable(),
  pointValue: z.number(),
  isActive: z.boolean(),
})
export type Instrument = z.infer<typeof instrumentSchema>

/** Setups et émotions partagent la même forme côté API (le nom de colonne diffère en base). */
export const labelInputSchema = z.object({ name: label })
export type LabelInput = z.input<typeof labelInputSchema>

export const labelUpdateSchema = z.object({
  name: label.optional(),
  isActive: z.boolean().optional(),
})
export type LabelUpdate = z.input<typeof labelUpdateSchema>

export const labelItemSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  isActive: z.boolean(),
})
export type LabelItem = z.infer<typeof labelItemSchema>

export const referentialsSchema = z.object({
  instruments: z.array(instrumentSchema),
  setups: z.array(labelItemSchema),
  emotions: z.array(labelItemSchema),
})
export type Referentials = z.infer<typeof referentialsSchema>
