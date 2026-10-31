/**
 * Énumérations métier partagées entre l'API (contraintes en base) et le front (formulaires).
 * Ce fichier est la source de vérité : la base les reprend via des enums Postgres.
 */

export const TRADE_DIRECTIONS = ['long', 'short'] as const
export type TradeDirection = (typeof TRADE_DIRECTIONS)[number]

export const EXIT_REASONS = [
  'target_hit',
  'stop_hit',
  'trailing_stop',
  'manual_plan',
  'manual_emotion',
  'session_end',
] as const
export type ExitReason = (typeof EXIT_REASONS)[number]

/** Libellés FR pour l'affichage. Gardés ici pour que le front et le bilan IA parlent la même langue. */
export const EXIT_REASON_LABELS: Record<ExitReason, string> = {
  target_hit: 'Objectif atteint',
  stop_hit: 'Stop touché',
  trailing_stop: 'Stop suiveur',
  manual_plan: 'Sortie manuelle (plan)',
  manual_emotion: 'Sortie manuelle (émotion)',
  session_end: 'Fin de séance',
}

/** Valeurs proposées à la création d'un compte ; l'utilisateur peut ensuite les modifier. */
export const DEFAULT_SETUPS = [
  'Cassure',
  'Pullback',
  'Rebond support',
  'Rejet résistance',
  'Range',
  'Retournement',
  'News',
] as const

export const DEFAULT_EMOTIONS = [
  'Calme',
  'Confiant',
  'Hésitant',
  'Peur',
  'FOMO',
  'Revanche',
  'Ennui',
  'Euphorie',
] as const

/** Devise du compte : tous les montants restitués sont dans cette devise. */
export const ACCOUNT_CURRENCY = 'EUR'

/** Devises de cotation des actifs, toutes publiées par la BCE. */
export const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'JPY', 'CAD', 'AUD'] as const
export type Currency = (typeof CURRENCIES)[number]
