/** Jour du taux d'un trade : la clôture réalise le gain, l'entrée sert tant qu'il est ouvert. */
export const referenceDay = (trade: { openedAt: string; closedAt?: string | null }): string =>
  (trade.closedAt ?? trade.openedAt).slice(0, 10)
