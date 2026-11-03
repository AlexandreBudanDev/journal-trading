import { z } from 'zod'

/**
 * Retour de Claude sur un trade (ADR-009) : un texte, des verdicts et des annotations dessinées sur le graphique.
 * Les niveaux s'expriment en prix (ceux du trade ou du plan, donc du courtier) ou en R depuis l'entrée : sans
 * prix bruts de la source de marché (ADR-022), c'est l'app qui place le dessin.
 */

export const REVIEW_ASPECTS = ['context', 'entry', 'stop', 'exit', 'discipline'] as const
export const REVIEW_RATINGS = ['good', 'ok', 'improve'] as const
export const REVIEW_ASPECT_LABELS: Record<(typeof REVIEW_ASPECTS)[number], string> = {
  context: 'Lecture du contexte',
  entry: 'Entrée',
  stop: 'Stop',
  exit: 'Sortie',
  discipline: 'Discipline',
}
export const REVIEW_RATING_LABELS: Record<(typeof REVIEW_RATINGS)[number], string> = {
  good: 'Bien',
  ok: 'Correct',
  improve: 'À revoir',
}

/** Assez pour un dessin lisible ; au-delà, le graphique devient illisible. */
export const MAX_ANNOTATIONS = 8

const label = z.string().trim().min(1, 'Libellé obligatoire.').max(80, '80 caractères maximum.')
const price = z.number().positive().max(1e12)
/** Bornes larges : un niveau à 20 R de l'entrée n'a plus rien à voir avec le trade. */
const r = z.number().min(-20).max(20)
const instant = z.iso.datetime({ offset: true, error: 'Heure ISO 8601 attendue.' })

const exactlyOne = (a: unknown, b: unknown): boolean => (a === undefined) !== (b === undefined)

export const reviewAnnotationSchema = z.discriminatedUnion('kind', [
  z
    .object({ kind: z.literal('level'), price: price.optional(), r: r.optional(), label })
    .refine(
      ({ price, r }) => exactlyOne(price, r),
      'Un niveau prend un prix ou un R, pas les deux.',
    ),
  z.object({ kind: z.literal('marker'), time: instant, label }),
  z
    .object({
      kind: z.literal('zone'),
      from: instant,
      to: instant,
      low: price.optional(),
      high: price.optional(),
      lowR: r.optional(),
      highR: r.optional(),
      label,
    })
    .refine(
      ({ from, to }) => Date.parse(from) < Date.parse(to),
      'La zone doit finir après son début.',
    )
    .refine(
      (zone) =>
        (zone.low !== undefined &&
        zone.high !== undefined &&
        zone.lowR === undefined &&
        zone.highR === undefined
          ? zone.low < zone.high
          : false) ||
        (zone.lowR !== undefined &&
        zone.highR !== undefined &&
        zone.low === undefined &&
        zone.high === undefined
          ? zone.lowR < zone.highR
          : false),
      'Une zone prend low < high (prix) ou lowR < highR (R), pas un mélange.',
    ),
])
export type ReviewAnnotation = z.infer<typeof reviewAnnotationSchema>

export const reviewVerdictSchema = z.object({
  aspect: z.enum(REVIEW_ASPECTS),
  rating: z.enum(REVIEW_RATINGS),
  comment: z.string().trim().max(200, '200 caractères maximum.').optional(),
})

export const tradeReviewInputSchema = z.object({
  summary: z.string().trim().min(1, 'Texte obligatoire.').max(3000, '3 000 caractères maximum.'),
  verdicts: z
    .array(reviewVerdictSchema)
    .max(REVIEW_ASPECTS.length)
    .refine(
      (verdicts) => new Set(verdicts.map(({ aspect }) => aspect)).size === verdicts.length,
      'Un seul verdict par aspect.',
    ),
  annotations: z.array(reviewAnnotationSchema).max(MAX_ANNOTATIONS),
})
export type TradeReviewInput = z.infer<typeof tradeReviewInputSchema>

export const tradeReviewSchema = tradeReviewInputSchema.extend({
  tradeId: z.uuid(),
  updatedAt: z.string(),
})
export type TradeReview = z.infer<typeof tradeReviewSchema>
