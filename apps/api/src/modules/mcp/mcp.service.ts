import { tradeReviewInputSchema, type TradeReview, type TradeReviewInput } from '@tj/shared'
import { NotFoundError, ValidationError } from '../../shared/errors.js'
import { generateSessionToken, hashSessionToken } from '../auth/session-token.js'
import type { McpRepository, TokenRow } from './mcp.repository.js'

/** Préfixe lisible : un jeton qui fuite se reconnaît dans un log ou un scan de secrets. */
const TOKEN_PREFIX = 'tj_'
const DAY_MS = 86_400_000
/** Même fenêtre que les bougies d'un trade : la veille, puis 4 heures après la sortie. */
const AFTER_EXIT_MS = 4 * 60 * 60_000

/** Jetons d'accès au serveur MCP : créés en ligne de commande, jamais depuis le web. */
export class ApiTokenService {
  constructor(
    private readonly repository: McpRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Le jeton en clair n'existe qu'ici : il est rendu une fois, puis seule son empreinte reste. */
  async create(email: string, name: string): Promise<{ token: string; row: TokenRow }> {
    const userId = await this.userId(email)
    const label = name.trim()
    if (!label || label.length > 60) throw new ValidationError('Nom de jeton : 1 à 60 caractères.')
    const token = `${TOKEN_PREFIX}${generateSessionToken()}`
    return { token, row: await this.repository.createToken(userId, label, hashSessionToken(token)) }
  }

  async list(email: string): Promise<TokenRow[]> {
    return this.repository.listTokens(await this.userId(email))
  }

  async revoke(email: string, id: string): Promise<void> {
    const revoked = await this.repository.revokeToken(await this.userId(email), id, this.now())
    if (!revoked) throw new NotFoundError('Jeton introuvable ou déjà révoqué.')
  }

  /** Utilisateur d'un en-tête `Authorization: Bearer tj_…`, ou undefined. */
  async authenticate(header: string | undefined): Promise<string | undefined> {
    const token = header?.match(/^Bearer (tj_[A-Za-z0-9_-]{43})$/)?.[1]
    if (!token) return undefined
    return this.repository.useToken(hashSessionToken(token), this.now())
  }

  private async userId(email: string): Promise<string> {
    const userId = await this.repository.findUserIdByEmail(email.trim().toLowerCase())
    if (!userId) throw new NotFoundError('Aucun compte pour cet e-mail.')
    return userId
  }
}

/** Retours de Claude sur les trades : validés, attachés à un trade du même compte, dans sa fenêtre de temps. */
export class TradeReviewService {
  constructor(
    private readonly repository: McpRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async save(userId: string, tradeId: string, input: unknown): Promise<TradeReview> {
    const review = tradeReviewInputSchema.parse(input)
    const trade = await this.repository.findTradeWindow(userId, tradeId)
    if (!trade) throw new NotFoundError('Trade introuvable.')

    // Un repère hors du graphique ne se verrait pas : on le refuse plutôt que de le perdre en silence.
    const from = trade.openedAt.getTime() - DAY_MS
    const to = (trade.closedAt ?? this.now()).getTime() + AFTER_EXIT_MS
    const inside = (instant: string): boolean => {
      const time = Date.parse(instant)
      return time >= from && time <= to
    }
    review.annotations.forEach((annotation, index) => {
      const times =
        annotation.kind === 'marker'
          ? [annotation.time]
          : annotation.kind === 'zone'
            ? [annotation.from, annotation.to]
            : []
      if (!times.every(inside)) {
        throw new ValidationError(
          `Annotation ${index + 1} hors du graphique : entre la veille de l'entrée et 4 h après la sortie.`,
        )
      }
    })

    await this.repository.saveReview(userId, tradeId, review satisfies TradeReviewInput)
    return (await this.repository.findReview(userId, tradeId)) as TradeReview
  }

  get(userId: string, tradeId: string): Promise<TradeReview | null> {
    return this.repository.findReview(userId, tradeId)
  }

  async delete(userId: string, tradeId: string): Promise<void> {
    if (!(await this.repository.deleteReview(userId, tradeId))) {
      throw new NotFoundError('Aucun retour de Claude sur ce trade.')
    }
  }

  reviewedTradeIds(userId: string, tradeIds: readonly string[]): Promise<Set<string>> {
    return this.repository.reviewedTradeIds(userId, tradeIds)
  }
}
