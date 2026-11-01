import type {
  AccountSecurity,
  ChangeEmail,
  ChangePassword,
  PublicUser,
  UpdateProfile,
  UserPreferences,
} from '@tj/shared'
import { ConflictError, NotFoundError, ValidationError } from '../../shared/errors.js'
import { toPublicUser } from '../auth/auth.service.js'
import { hashPassword, verifyPassword } from '../auth/password.js'
import { hashSessionToken } from '../auth/session-token.js'
import type { AccountRecord, ProfileRepository } from './profile.repository.js'

/** Erreur rattachée à un champ : le formulaire l'affiche sous celui-ci. */
const fieldError = (path: string, message: string): ValidationError =>
  new ValidationError(message, [{ path, message }])

/**
 * Règles du compte connecté. Un mot de passe erroné répond 400 et non 401 : la session reste valide,
 * le front ne doit surtout pas renvoyer vers la connexion.
 */
export class ProfileService {
  constructor(
    private readonly repository: ProfileRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  private async account(userId: string): Promise<AccountRecord> {
    const account = await this.repository.findAccount(userId)
    if (!account) throw new NotFoundError('Compte introuvable.')
    return account
  }

  private async assertPassword(account: AccountRecord, password: string): Promise<void> {
    if (!(await verifyPassword(account.passwordHash, password))) {
      throw fieldError('currentPassword', 'Mot de passe incorrect.')
    }
  }

  private published(account: AccountRecord | undefined): PublicUser {
    if (!account) throw new NotFoundError('Compte introuvable.')
    return toPublicUser(account)
  }

  async updateProfile(userId: string, { displayName }: UpdateProfile): Promise<PublicUser> {
    return this.published(await this.repository.updateDisplayName(userId, displayName || null))
  }

  async savePreferences(userId: string, preferences: UserPreferences): Promise<PublicUser> {
    return this.published(await this.repository.updatePreferences(userId, preferences))
  }

  /** Le mot de passe protège cet identifiant de connexion d'une session laissée ouverte. */
  async changeEmail(userId: string, { email, currentPassword }: ChangeEmail): Promise<PublicUser> {
    const account = await this.account(userId)
    await this.assertPassword(account, currentPassword)
    if (await this.repository.emailTaken(email, userId)) {
      throw new ConflictError('Un compte existe déjà pour cet e-mail.')
    }
    return this.published(await this.repository.updateEmail(userId, email))
  }

  /** Révoque les autres sessions : changer de mot de passe doit chasser quiconque l'aurait volé. */
  async changePassword(
    userId: string,
    sessionToken: string,
    { currentPassword, newPassword }: ChangePassword,
  ): Promise<void> {
    const account = await this.account(userId)
    await this.assertPassword(account, currentPassword)
    if (currentPassword === newPassword) {
      throw fieldError('newPassword', 'Le nouveau mot de passe doit être différent de l’actuel.')
    }
    await this.repository.replacePassword(
      userId,
      await hashPassword(newPassword),
      this.now(),
      hashSessionToken(sessionToken),
    )
  }

  async security(userId: string, sessionToken: string): Promise<AccountSecurity> {
    const account = await this.account(userId)
    return {
      createdAt: account.createdAt.toISOString(),
      passwordChangedAt: account.passwordChangedAt?.toISOString() ?? null,
      otherSessions: await this.repository.countOtherSessions(
        userId,
        hashSessionToken(sessionToken),
        this.now(),
      ),
    }
  }

  revokeOtherSessions(userId: string, sessionToken: string): Promise<number> {
    return this.repository.deleteOtherSessions(userId, hashSessionToken(sessionToken))
  }
}
