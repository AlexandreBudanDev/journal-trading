import { ACCOUNT_CURRENCY, type Currency, type FxRate } from '@tj/shared'
import type { FxProvider } from './ecb.js'
import type { FxRepository } from './fx.repository.js'

/** Assez large pour couvrir un week-end prolongé par des jours fériés. */
const LOOKBACK_DAYS = 7
const DAY_MS = 86_400_000

/** Taux de conversion vers la devise du compte. */
export class FxService {
  constructor(
    private readonly repository: FxRepository,
    private readonly provider: FxProvider,
  ) {}

  /**
   * Taux applicable à une date : celui du jour, sinon le dernier publié avant.
   * null seulement si la BCE est injoignable et que rien n'est en cache : à saisir à la main.
   */
  async rateFor(currency: Currency, date: string): Promise<FxRate | null> {
    if (currency === ACCOUNT_CURRENCY) return { rate: 1, rateDate: date }

    const cached = await this.repository.find(currency, date)
    if (cached) return cached

    const from = new Date(Date.parse(date) - LOOKBACK_DAYS * DAY_MS).toISOString().slice(0, 10)
    try {
      await this.repository.save(currency, await this.provider(currency, from, date))
    } catch {
      // Une panne de la BCE ne doit pas bloquer la saisie : le cache prend le relais ci-dessous,
      // et la date du taux, affichée dans le formulaire, signale qu'il n'est pas du jour.
    }
    return (await this.repository.latestUpTo(currency, date)) ?? null
  }
}
