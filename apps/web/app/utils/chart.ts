/** Aides des graphiques SVG. Rien de métier ici : les statistiques viennent de @tj/shared. */

/** Graduations rondes (pas de 1, 2 ou 5 × 10ⁿ) couvrant l'intervalle. */
export function niceTicks(min: number, max: number, target: number): number[] {
  const span = max - min || 1
  const rough = span / Math.max(target, 1)
  const magnitude = 10 ** Math.floor(Math.log10(rough))
  const residual = rough / magnitude
  const step = (residual > 5 ? 10 : residual > 2 ? 5 : residual > 1 ? 2 : 1) * magnitude
  const ticks: number[] = []
  for (let tick = Math.floor(min / step) * step; tick < max + step; tick += step) {
    ticks.push(Math.round(tick * 1e6) / 1e6)
    if (tick >= max) break
  }
  return ticks
}

/** Graduation compacte en R : l'axe n'a pas à porter deux décimales. */
export const formatTick = (value: number): string =>
  `${value > 0 ? '+' : ''}${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value)}`

/** Colonne à bout arrondi côté valeur, carrée côté ligne de base. */
export function barPath(x: number, width: number, base: number, end: number, radius = 4): string {
  const height = Math.abs(end - base)
  const r = Math.min(radius, width / 2, height)
  const dir = end < base ? 1 : -1
  return [
    `M${x} ${base}`,
    `V${end + dir * r}`,
    `Q${x} ${end} ${x + r} ${end}`,
    `H${x + width - r}`,
    `Q${x + width} ${end} ${x + width} ${end + dir * r}`,
    `V${base}`,
    'Z',
  ].join(' ')
}

/** Taille du texte en px : réglée par le compte, elle décide de la place laissée aux graduations. */
export const rootFontSize = (): number =>
  Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 15
