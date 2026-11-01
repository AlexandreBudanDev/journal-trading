import { newPasswordSchema, normalizePreferences, type PublicUser } from '@tj/shared'
import { ConflictError, InvalidCredentialsError } from '../../shared/errors.js'
import type { AuthRepository, UserRecord } from './auth.repository.js'
import { getDummyHash, hashPassword, verifyPassword } from './password.js'
import { generateSessionToken, hashSessionToken } from './session-token.js'

export interface AuthServiceOptions {
  sessionTtlDays: number
  /** Injectable pour des tests déterministes. */
  now?: () => Date
}

export interface SessionGrant {
  token: string
  expiresAt: Date
  user: PublicUser
}

const DAY_MS = 24 * 60 * 60 * 1000

/** Ne garde que le public ; le hash du mot de passe ne sort jamais de ce service. */
export const toPublicUser = (user: Omit<UserRecord, 'passwordHash'>): PublicUser => ({
  id: user.id,
  email: user.email,
  displayName: user.displayName,
  preferences: normalizePreferences(user.preferences),
})

/** Règles d'authentification : création de compte, connexion, résolution et révocation de session. */
export class AuthService {
  private readonly now: () => Date

  constructor(
    private readonly repository: AuthRepository,
    private readonly options: AuthServiceOptions,
  ) {
    this.now = options.now ?? (() => new Date())
  }

  async createUser(email: string, password: string): Promise<PublicUser> {
    const normalizedEmail = email.trim().toLowerCase()
    newPasswordSchema.parse(password)

    if (await this.repository.findUserByEmail(normalizedEmail)) {
      throw new ConflictError('Un compte existe déjà pour cet e-mail.')
    }
    return toPublicUser(
      await this.repository.createUserWithDefaults(normalizedEmail, await hashPassword(password)),
    )
  }

  async login(email: string, password: string): Promise<SessionGrant> {
    const user = await this.repository.findUserByEmail(email)

    // On vérifie toujours un hash, même si l'utilisateur n'existe pas (temps de réponse constant).
    const passwordMatches = await verifyPassword(
      user?.passwordHash ?? (await getDummyHash()),
      password,
    )
    if (!user || !passwordMatches) throw new InvalidCredentialsError()

    const token = generateSessionToken()
    const expiresAt = new Date(this.now().getTime() + this.options.sessionTtlDays * DAY_MS)
    await this.repository.createSession(hashSessionToken(token), user.id, expiresAt)

    return { token, expiresAt, user: toPublicUser(user) }
  }

  async resolveSession(token: string): Promise<PublicUser | undefined> {
    const user = await this.repository.findUserBySession(hashSessionToken(token), this.now())
    return user && toPublicUser(user)
  }

  logout(token: string): Promise<void> {
    return this.repository.deleteSession(hashSessionToken(token))
  }

  purgeExpiredSessions(): Promise<number> {
    return this.repository.deleteExpiredSessions(this.now())
  }
}
