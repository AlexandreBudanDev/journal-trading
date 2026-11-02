import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  date,
  index,
  integer,
  pgEnum,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
import { EXIT_REASONS, TRADE_DIRECTIONS } from '@tj/shared'
import { decimal, id, money, timestamps } from './_columns.js'
import { emotions, instruments, setups } from './referentials.js'
import { users } from './users.js'

export const tradeDirection = pgEnum('trade_direction', TRADE_DIRECTIONS)
export const exitReason = pgEnum('exit_reason', EXIT_REASONS)

/** Une journée de trading : plan avant séance et bilan après séance. */
export const tradingDays = pgTable(
  'trading_days',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Date de séance (sans fuseau) : c'est la journée telle que vécue par le trader. */
    sessionDate: date({ mode: 'string' }).notNull(),

    // 1. Plan
    marketContext: text(),
    keyLevels: text(),
    economicEvents: text(),
    scenarios: text(),
    maxDailyLoss: money(),
    maxTrades: integer(),
    energyLevel: smallint(),
    mindset: text(),

    // 2. Bilan
    reviewWentWell: text(),
    reviewMainMistake: text(),
    reviewRuleTomorrow: text(),

    ...timestamps,
  },
  (t) => [
    unique().on(t.userId, t.sessionDate),
    check('trading_days_energy_level_range', sql`${t.energyLevel} BETWEEN 1 AND 5`),
    check('trading_days_max_trades_positive', sql`${t.maxTrades} > 0`),
    check('trading_days_max_daily_loss_positive', sql`${t.maxDailyLoss} > 0`),
  ],
)

/**
 * Un trade = exécution (chiffres) + partie humaine (raison, émotion, respect du plan).
 * Les métriques (risque, R, résultat) sont calculées par @tj/shared et jamais stockées.
 */
export const trades = pgTable(
  'trades',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tradingDayId: uuid()
      .notNull()
      .references(() => tradingDays.id, { onDelete: 'cascade' }),
    // Un référentiel utilisé ne peut pas être supprimé (restrict) : on le désactive à la place.
    instrumentId: uuid()
      .notNull()
      .references(() => instruments.id, { onDelete: 'restrict' }),
    setupId: uuid().references(() => setups.id, { onDelete: 'restrict' }),
    emotionId: uuid().references(() => emotions.id, { onDelete: 'restrict' }),

    // Entrée
    direction: tradeDirection().notNull(),
    openedAt: timestamp({ withTimezone: true }).notNull(),
    entryPrice: decimal().notNull(),
    stopPrice: decimal().notNull(),
    targetPrice: decimal(),
    quantity: decimal().notNull(),
    entryReason: text(),

    // Sortie
    closedAt: timestamp({ withTimezone: true }),
    exitPrice: decimal(),
    exitReason: exitReason(),
    fees: money().notNull().default(0),

    // Conversion vers la devise du compte. Une donnée d'origine, comme un prix, pas une métrique :
    // figée sur le trade pour que l'historique ne dépende pas du cours du jour.
    fxRate: decimal().notNull().default(1),
    /** Date de publication du taux ; null s'il est saisi à la main ou si l'actif est en euros. */
    fxRateDate: date({ mode: 'string' }),

    // Retour d'expérience
    followedPlan: boolean(),
    lesson: text(),
    screenshotUrl: text(),

    /** Identifiant d'ordre chez le courtier : clé de dédoublonnage pour le futur import xStation. */
    brokerReference: text(),

    ...timestamps,
  },
  (t) => [
    index().on(t.userId, t.openedAt),
    index().on(t.tradingDayId),
    unique().on(t.userId, t.brokerReference),
    check('trades_quantity_positive', sql`${t.quantity} > 0`),
    check('trades_stop_differs_from_entry', sql`${t.stopPrice} <> ${t.entryPrice}`),
    check('trades_fees_non_negative', sql`${t.fees} >= 0`),
    check('trades_fx_rate_positive', sql`${t.fxRate} > 0`),
    // Une sortie est complète ou absente : jamais un prix sans date, ni l'inverse.
    check('trades_exit_consistency', sql`(${t.exitPrice} IS NULL) = (${t.closedAt} IS NULL)`),
    check(
      'trades_closed_after_opened',
      sql`${t.closedAt} IS NULL OR ${t.closedAt} >= ${t.openedAt}`,
    ),
  ],
)
