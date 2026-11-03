import { index, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import type { ReviewAnnotation, TradeReviewInput } from '@tj/shared'
import { id, timestamps } from './_columns.js'
import { trades } from './journal.js'
import { users } from './users.js'

/**
 * Jetons d'accès au serveur MCP (ADR-009). Seule l'empreinte SHA-256 est stockée, comme pour les sessions :
 * une fuite de la table ne donne accès à rien. Révoqué, un jeton reste visible pour savoir ce qui a existé.
 */
export const apiTokens = pgTable(
  'api_tokens',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    tokenHash: text().notNull().unique(),
    lastUsedAt: timestamp({ withTimezone: true }),
    revokedAt: timestamp({ withTimezone: true }),
    createdAt: timestamp({ withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index().on(t.userId)],
)

/** Retour de Claude sur un trade : sa seule écriture, dans une table à part, jamais dans le journal. */
export const tradeReviews = pgTable('trade_reviews', {
  tradeId: uuid()
    .primaryKey()
    .references(() => trades.id, { onDelete: 'cascade' }),
  userId: uuid()
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  summary: text().notNull(),
  verdicts: jsonb().$type<TradeReviewInput['verdicts']>().notNull(),
  annotations: jsonb().$type<ReviewAnnotation[]>().notNull(),
  ...timestamps,
})
