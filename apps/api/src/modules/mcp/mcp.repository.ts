import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import type { TradeReview, TradeReviewInput } from '@tj/shared'
import type { Database } from '../../db/client.js'
import { apiTokens, tradeReviews, trades, users } from '../../db/schema/index.js'

export interface TokenRow {
  id: string
  name: string
  createdAt: Date
  lastUsedAt: Date | null
  revokedAt: Date | null
}

const tokenColumns = {
  id: apiTokens.id,
  name: apiTokens.name,
  createdAt: apiTokens.createdAt,
  lastUsedAt: apiTokens.lastUsedAt,
  revokedAt: apiTokens.revokedAt,
}

/** Jetons MCP et retours de Claude. Chaque requête est filtrée par utilisateur. */
export class McpRepository {
  constructor(private readonly db: Database) {}

  // 1. Jetons ------------------------------------------------------------------------------------

  async findUserIdByEmail(email: string): Promise<string | undefined> {
    const [row] = await this.db.select({ id: users.id }).from(users).where(eq(users.email, email))
    return row?.id
  }

  async createToken(userId: string, name: string, tokenHash: string): Promise<TokenRow> {
    const [row] = await this.db
      .insert(apiTokens)
      .values({ userId, name, tokenHash })
      .returning(tokenColumns)
    if (!row) throw new Error('Insertion de jeton sans retour.')
    return row
  }

  listTokens(userId: string): Promise<TokenRow[]> {
    return this.db
      .select(tokenColumns)
      .from(apiTokens)
      .where(eq(apiTokens.userId, userId))
      .orderBy(desc(apiTokens.createdAt))
  }

  /** Utilisateur d'un jeton valide, et date d'usage mise à jour au passage. */
  async useToken(tokenHash: string, now: Date): Promise<string | undefined> {
    const [row] = await this.db
      .update(apiTokens)
      .set({ lastUsedAt: now })
      .where(and(eq(apiTokens.tokenHash, tokenHash), isNull(apiTokens.revokedAt)))
      .returning({ userId: apiTokens.userId })
    return row?.userId
  }

  async revokeToken(userId: string, id: string, now: Date): Promise<boolean> {
    const rows = await this.db
      .update(apiTokens)
      .set({ revokedAt: now })
      .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt)))
      .returning({ id: apiTokens.id })
    return rows.length > 0
  }

  // 2. Retours de Claude -------------------------------------------------------------------------

  async findTradeWindow(userId: string, tradeId: string) {
    const [row] = await this.db
      .select({ openedAt: trades.openedAt, closedAt: trades.closedAt })
      .from(trades)
      .where(and(eq(trades.id, tradeId), eq(trades.userId, userId)))
    return row
  }

  async saveReview(userId: string, tradeId: string, review: TradeReviewInput): Promise<void> {
    await this.db
      .insert(tradeReviews)
      .values({ tradeId, userId, ...review })
      .onConflictDoUpdate({
        target: tradeReviews.tradeId,
        set: { ...review, updatedAt: new Date() },
      })
  }

  async findReview(userId: string, tradeId: string): Promise<TradeReview | null> {
    const [row] = await this.db
      .select({
        tradeId: tradeReviews.tradeId,
        summary: tradeReviews.summary,
        verdicts: tradeReviews.verdicts,
        annotations: tradeReviews.annotations,
        updatedAt: tradeReviews.updatedAt,
      })
      .from(tradeReviews)
      .where(and(eq(tradeReviews.tradeId, tradeId), eq(tradeReviews.userId, userId)))
    return row ? { ...row, updatedAt: row.updatedAt.toISOString() } : null
  }

  async deleteReview(userId: string, tradeId: string): Promise<boolean> {
    const rows = await this.db
      .delete(tradeReviews)
      .where(and(eq(tradeReviews.tradeId, tradeId), eq(tradeReviews.userId, userId)))
      .returning({ tradeId: tradeReviews.tradeId })
    return rows.length > 0
  }

  async reviewedTradeIds(userId: string, tradeIds: readonly string[]): Promise<Set<string>> {
    if (tradeIds.length === 0) return new Set()
    const rows = await this.db
      .select({ tradeId: tradeReviews.tradeId })
      .from(tradeReviews)
      .where(and(eq(tradeReviews.userId, userId), inArray(tradeReviews.tradeId, [...tradeIds])))
    return new Set(rows.map(({ tradeId }) => tradeId))
  }
}
