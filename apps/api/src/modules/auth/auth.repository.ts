import { and, eq, gt, lt } from 'drizzle-orm'
import { DEFAULT_EMOTIONS, DEFAULT_SETUPS } from '@tj/shared'
import type { Database } from '../../db/client.js'
import { emotions, sessions, setups, users } from '../../db/schema/index.js'

export interface UserRecord {
  id: string
  email: string
  passwordHash: string
}

/** Accès aux données d'authentification. Aucune règle métier ici : uniquement des requêtes. */
export class AuthRepository {
  constructor(private readonly db: Database) {}

  async findUserByEmail(email: string): Promise<UserRecord | undefined> {
    const [user] = await this.db
      .select({ id: users.id, email: users.email, passwordHash: users.passwordHash })
      .from(users)
      .where(eq(users.email, email))
      .limit(1)
    return user
  }

  /** Crée l'utilisateur et ses référentiels par défaut de façon atomique. */
  async createUserWithDefaults(
    email: string,
    passwordHash: string,
  ): Promise<{ id: string; email: string }> {
    return this.db.transaction(async (tx) => {
      const [user] = await tx
        .insert(users)
        .values({ email, passwordHash })
        .returning({ id: users.id, email: users.email })
      if (!user) throw new Error('Insertion utilisateur sans retour.')

      await tx.insert(setups).values(DEFAULT_SETUPS.map((name) => ({ userId: user.id, name })))
      await tx
        .insert(emotions)
        .values(DEFAULT_EMOTIONS.map((label) => ({ userId: user.id, label })))
      return user
    })
  }

  async createSession(tokenHash: string, userId: string, expiresAt: Date): Promise<void> {
    await this.db.insert(sessions).values({ tokenHash, userId, expiresAt })
  }

  /** Renvoie l'utilisateur d'une session encore valide. */
  async findUserBySession(
    tokenHash: string,
    now: Date,
  ): Promise<{ id: string; email: string } | undefined> {
    const [row] = await this.db
      .select({ id: users.id, email: users.email })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)))
      .limit(1)
    return row
  }

  async deleteSession(tokenHash: string): Promise<void> {
    await this.db.delete(sessions).where(eq(sessions.tokenHash, tokenHash))
  }

  async deleteExpiredSessions(now: Date): Promise<number> {
    const deleted = await this.db
      .delete(sessions)
      .where(lt(sessions.expiresAt, now))
      .returning({ tokenHash: sessions.tokenHash })
    return deleted.length
  }
}
