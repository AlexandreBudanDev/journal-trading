import { and, count, eq, gt, ne } from 'drizzle-orm'
import type { UserPreferences } from '@tj/shared'
import type { Database } from '../../db/client.js'
import { sessions, users } from '../../db/schema/index.js'

export interface AccountRecord {
  id: string
  email: string
  displayName: string | null
  preferences: unknown
  passwordHash: string
  createdAt: Date
  passwordChangedAt: Date | null
}

const ACCOUNT_COLUMNS = {
  id: users.id,
  email: users.email,
  displayName: users.displayName,
  preferences: users.preferences,
  passwordHash: users.passwordHash,
  createdAt: users.createdAt,
  passwordChangedAt: users.passwordChangedAt,
}

/** Accès aux données du compte. Aucune règle métier ici : uniquement des requêtes. */
export class ProfileRepository {
  constructor(private readonly db: Database) {}

  async findAccount(userId: string): Promise<AccountRecord | undefined> {
    const [account] = await this.db
      .select(ACCOUNT_COLUMNS)
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    return account
  }

  async emailTaken(email: string, exceptUserId: string): Promise<boolean> {
    const [row] = await this.db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.email, email), ne(users.id, exceptUserId)))
      .limit(1)
    return row !== undefined
  }

  private async update(
    userId: string,
    values: Partial<typeof users.$inferInsert>,
  ): Promise<AccountRecord | undefined> {
    const [account] = await this.db
      .update(users)
      .set(values)
      .where(eq(users.id, userId))
      .returning(ACCOUNT_COLUMNS)
    return account
  }

  updateDisplayName(userId: string, displayName: string | null) {
    return this.update(userId, { displayName })
  }

  updateEmail(userId: string, email: string) {
    return this.update(userId, { email })
  }

  updatePreferences(userId: string, preferences: UserPreferences) {
    return this.update(userId, { preferences })
  }

  /** Mot de passe et révocation dans la même transaction : pas d'instant où l'ancien accès survit au nouveau. */
  async replacePassword(
    userId: string,
    passwordHash: string,
    changedAt: Date,
    keepTokenHash: string,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ passwordHash, passwordChangedAt: changedAt })
        .where(eq(users.id, userId))
      await tx
        .delete(sessions)
        .where(and(eq(sessions.userId, userId), ne(sessions.tokenHash, keepTokenHash)))
    })
  }

  async countOtherSessions(userId: string, tokenHash: string, now: Date): Promise<number> {
    const [row] = await this.db
      .select({ total: count() })
      .from(sessions)
      .where(
        and(
          eq(sessions.userId, userId),
          ne(sessions.tokenHash, tokenHash),
          gt(sessions.expiresAt, now),
        ),
      )
    return row?.total ?? 0
  }

  async deleteOtherSessions(userId: string, tokenHash: string): Promise<number> {
    const deleted = await this.db
      .delete(sessions)
      .where(and(eq(sessions.userId, userId), ne(sessions.tokenHash, tokenHash)))
      .returning({ tokenHash: sessions.tokenHash })
    return deleted.length
  }
}
