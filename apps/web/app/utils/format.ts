/**
 * Formatage d'affichage (fr-FR). Une valeur absente s'affiche « — » partout, pour une lecture homogène.
 */
const EMPTY = '—'

const numberFormat = (digits: number) =>
  new Intl.NumberFormat('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits })

export function formatR(value: number | null | undefined): string {
  if (value == null) return EMPTY
  const sign = value > 0 ? '+' : ''
  return `${sign}${numberFormat(2).format(value)} R`
}

/** Montant en euros. Signé par défaut (un résultat) ; `signed: false` pour un montant neutre (risque, frais). */
export function formatMoney(
  value: number | null | undefined,
  { signed = true }: { signed?: boolean } = {},
): string {
  if (value == null) return EMPTY
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    signDisplay: signed ? 'exceptZero' : 'auto',
  }).format(value)
}

export function formatPercent(value: number | null | undefined): string {
  if (value == null) return EMPTY
  return new Intl.NumberFormat('fr-FR', { style: 'percent', maximumFractionDigits: 0 }).format(
    value,
  )
}

export function formatNumber(value: number | null | undefined, maxDigits = 5): string {
  if (value == null) return EMPTY
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: maxDigits }).format(value)
}

/** Classe CSS de couleur selon le signe d'un résultat. */
export const resultClass = (value: number | null | undefined): string =>
  value == null || value === 0 ? '' : value > 0 ? 'gain' : 'loss'
