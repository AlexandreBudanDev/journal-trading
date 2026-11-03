import type { ReviewAnnotation, Trade } from '@tj/shared'

/** Prix d'un niveau exprimé en R : +1 R = un risque (entrée → stop) en faveur du trade. */
export function priceFromR(trade: Trade, r: number): number {
  const risk = Math.abs(trade.entryPrice - trade.stopPrice)
  return trade.entryPrice + (trade.direction === 'long' ? 1 : -1) * r * risk
}

/** Bornes de prix d'une zone, quelle que soit l'unité choisie par Claude. */
export function zoneBounds(
  trade: Trade,
  zone: Extract<ReviewAnnotation, { kind: 'zone' }>,
): { low: number; high: number } {
  if (zone.low !== undefined && zone.high !== undefined) return { low: zone.low, high: zone.high }
  const a = priceFromR(trade, zone.lowR ?? 0)
  const b = priceFromR(trade, zone.highR ?? 0)
  return { low: Math.min(a, b), high: Math.max(a, b) }
}

/** L'annotation dite en mots : la lecture d'écran et la liste sous le graphique en ont besoin. */
export function describeAnnotation(trade: Trade, annotation: ReviewAnnotation): string {
  const price = (value: number): string => formatNumber(value, 5)
  switch (annotation.kind) {
    case 'level': {
      const value = annotation.price ?? priceFromR(trade, annotation.r ?? 0)
      const r = annotation.r !== undefined ? ` (${formatR(annotation.r)})` : ''
      return `Niveau ${price(value)}${r} : ${annotation.label}`
    }
    case 'marker':
      return `${toLocalTime(annotation.time)} : ${annotation.label}`
    case 'zone': {
      const { low, high } = zoneBounds(trade, annotation)
      return `Zone de ${toLocalTime(annotation.from)} à ${toLocalTime(annotation.to)}, entre ${price(low)} et ${price(high)} : ${annotation.label}`
    }
  }
}
