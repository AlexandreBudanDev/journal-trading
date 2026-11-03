import type { MarketTrend, TradeCandles, TradeDirection } from '@tj/shared'

type Facts = NonNullable<TradeCandles['facts']>

const TRENDS: Record<MarketTrend, string> = {
  up: 'haussier',
  down: 'baissier',
  range: 'sans direction nette',
}

const atr = (value: number): string => `${formatNumber(value, 1)} ATR`

/** Les faits de l'app, dits en phrases : ce que tu voyais, puis ce qui s'est passé. */
export function beforeEntrySentences(facts: Facts, direction: TradeDirection): string[] {
  const before = facts.before
  if (!before) return []
  const side = direction === 'long' ? 'achat' : 'vente'
  // Sous une demi-ATR, l'écart n'a pas de sens : dire « proche » plutôt que « 0 ATR plus loin ».
  const extension =
    Math.abs(before.extensionAtr) < 0.5
      ? 'Ton entrée était proche de la moyenne de la dernière heure.'
      : before.extensionAtr > 0
        ? `Le prix était déjà ${atr(before.extensionAtr)} au-delà de la moyenne de la dernière heure, dans le sens de ton ${side}.`
        : `Le prix était ${atr(-before.extensionAtr)} en deçà de la moyenne de la dernière heure, à contre-sens de ton ${side}.`
  return [
    `Sur 6 h, le marché était ${TRENDS[before.trendLong]} ; sur la dernière heure, ${TRENDS[before.trendShort]}.`,
    extension,
    `Dans le range des 6 dernières heures, tu es entré à ${formatPercent(before.rangePosition)} (0 % au plus bas, 100 % au plus haut).`,
    `Ton stop était à ${atr(before.stopAtr)}, une bougie de 5 minutes bougeant en moyenne de 1 ATR.`,
  ]
}

export function afterEntrySentences(facts: Facts): string[] {
  const after = facts.after
  if (!after) return []
  const sentences = [
    `Pendant le trade, le prix est allé jusqu’à ${formatR(after.maxGainR)} en ta faveur et ${formatR(after.maxLossR)} contre toi.`,
  ]
  if (after.realizedR === null) return [...sentences, 'Le trade est encore ouvert.']
  if (after.targetReachedAfterExit === true)
    sentences.push('Après ta sortie, l’objectif a été atteint.')
  if (after.targetReachedAfterExit === false)
    sentences.push(
      'Après ta sortie, l’objectif n’a pas été atteint dans les 4 heures, ou seulement après ton stop.',
    )
  if (after.afterExitMaxR !== null)
    sentences.push(
      `Dans les 4 heures suivantes, le meilleur point a été ${formatR(after.afterExitMaxR)}.`,
    )
  return sentences
}
