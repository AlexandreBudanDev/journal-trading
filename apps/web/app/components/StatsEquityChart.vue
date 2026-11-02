<script setup lang="ts">
import type { Statistics } from '@tj/shared'

/** Courbe des R cumulés, trade après trade : un pas par trade, pour ne pas écraser les séances chargées. */
const props = defineProps<{ points: Statistics['equity'] }>()

const HEIGHT_REM = 15
const { root, width, active, onKeydown, clear } = useChartNavigation(() => props.points.length)

const font = computed(() => (width.value ? rootFontSize() : 15))
const height = computed(() => HEIGHT_REM * font.value)
const margin = computed(() => ({
  top: 12,
  right: 12,
  bottom: font.value * 2,
  left: font.value * 3.2,
}))

const values = computed(() => [0, ...props.points.map((point) => point.cumulativeR)])
const ticks = computed(() =>
  niceTicks(
    Math.min(...values.value),
    Math.max(...values.value),
    height.value / (font.value * 3.5),
  ),
)
/** Calé sur les valeurs et non sur les graduations : pas de bande vide sous la courbe. */
const domain = computed(() => {
  const min = Math.min(...values.value)
  const max = Math.max(...values.value)
  const padding = (max - min || 1) * 0.05
  return [min - padding, max + padding] as const
})
const visibleTicks = computed(() =>
  ticks.value.filter((tick) => tick >= domain.value[0] && tick <= domain.value[1]),
)

const innerWidth = computed(() => Math.max(width.value - margin.value.left - margin.value.right, 1))
const x = (index: number): number =>
  margin.value.left + (innerWidth.value * index) / Math.max(props.points.length - 1, 1)
const y = (value: number): number => {
  const [min, max] = domain.value
  const inner = height.value - margin.value.top - margin.value.bottom
  return margin.value.top + inner * (1 - (value - min) / (max - min || 1))
}

const line = computed(() =>
  props.points
    .map((point, index) => `${index ? 'L' : 'M'}${x(index)} ${y(point.cumulativeR)}`)
    .join(' '),
)
const area = computed(() => {
  const last = props.points.length - 1
  return `${line.value} L${x(last)} ${y(0)} L${x(0)} ${y(0)} Z`
})

/** Un repère par mois, en nombre limité par la largeur disponible. */
const months = computed(() => {
  const seen = new Map<string, number>()
  props.points.forEach((point, index) => {
    const month = monthOf(point.sessionDate)
    if (!seen.has(month)) seen.set(month, index)
  })
  const labels = [...seen].map(([month, index]) => ({ month, index }))
  const room = Math.max(Math.floor(innerWidth.value / (font.value * 3.2)), 1)
  const every = Math.ceil(labels.length / room)
  return labels.filter((_, index) => index % every === 0)
})
const monthLabel = (month: string): string => {
  const [year, number] = month.split('-').map(Number) as [number, number]
  return new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(new Date(year, number - 1, 1))
}

function onPointerMove(event: PointerEvent): void {
  const box = (event.currentTarget as Element).getBoundingClientRect()
  const ratio = (event.clientX - box.left - margin.value.left) / innerWidth.value
  const last = props.points.length - 1
  active.value = Math.min(Math.max(Math.round(ratio * last), 0), last)
}

const current = computed(() => (active.value === null ? null : props.points[active.value]))

/** Vue tableau : un bilan par mois, lisible sans survol ni graphique. */
const monthly = computed(() =>
  [...Map.groupBy(props.points, (point) => monthOf(point.sessionDate))].map(([month, points]) => ({
    month,
    trades: points.length,
    r: points.reduce((sum, point) => sum + point.r, 0),
    cumulative: points.at(-1)!.cumulativeR,
    pnl: points.at(-1)!.cumulativePnl,
  })),
)
const summary = computed(() => {
  const last = props.points.at(-1)
  return last
    ? `Courbe des R cumulés sur ${last.trade} trades, jusqu’à ${formatR(last.cumulativeR)}. Flèches gauche et droite pour parcourir les trades.`
    : ''
})
</script>

<template>
  <div ref="root" class="chart">
    <svg
      v-if="width"
      :viewBox="`0 0 ${width} ${height}`"
      :height="height"
      role="img"
      :aria-label="summary"
      tabindex="0"
      @pointermove="onPointerMove"
      @pointerleave="clear"
      @blur="clear"
      @keydown="onKeydown"
    >
      <g v-for="tick in visibleTicks" :key="tick">
        <line
          :class="tick === 0 ? 'chart-zero' : 'chart-grid'"
          :x1="margin.left"
          :x2="width - margin.right"
          :y1="y(tick)"
          :y2="y(tick)"
        />
        <text class="chart-axis" :x="margin.left - 8" :y="y(tick)" text-anchor="end" dy="0.35em">
          {{ formatTick(tick) }}
        </text>
      </g>
      <text
        v-for="item in months"
        :key="item.month"
        class="chart-axis"
        :x="x(item.index)"
        :text-anchor="x(item.index) > width - font * 3 ? 'end' : 'start'"
        :y="height - font * 0.5"
      >
        {{ monthLabel(item.month) }}
      </text>
      <path class="area" :d="area" />
      <path class="line" :d="line" />
      <template v-if="current && active !== null">
        <line
          class="chart-grid"
          :x1="x(active)"
          :x2="x(active)"
          :y1="margin.top"
          :y2="height - margin.bottom"
        />
        <circle class="marker" :cx="x(active)" :cy="y(current.cumulativeR)" r="5" />
      </template>
    </svg>
    <ChartTooltip
      v-if="current && active !== null"
      :x="x(active)"
      :y="Math.min(y(current.cumulativeR), height - 110)"
      :width="width"
    >
      <strong class="num">{{ formatR(current.cumulativeR) }}</strong>
      <span class="num">{{ formatMoney(current.cumulativePnl) }}</span>
      <div class="muted">
        Trade {{ current.trade }} : {{ formatR(current.r) }}<br />
        <span class="capitalize-first">{{ formatDateWithYear(current.sessionDate) }}</span>
      </div>
    </ChartTooltip>
  </div>
  <details class="chart-data">
    <summary>Voir les données par mois</summary>
    <div class="table-wrap">
      <table class="data">
        <thead>
          <tr>
            <th scope="col">Mois</th>
            <th scope="col" class="num">Trades</th>
            <th scope="col" class="num">Résultat</th>
            <th scope="col" class="num">Cumul</th>
            <th scope="col" class="num">Cumul €</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in monthly" :key="row.month">
            <td class="capitalize-first">{{ formatMonthYear(row.month) }}</td>
            <td class="num">{{ row.trades }}</td>
            <td class="num" :class="resultClass(row.r)">{{ formatR(row.r) }}</td>
            <td class="num">{{ formatR(row.cumulative) }}</td>
            <td class="num">{{ formatMoney(row.pnl) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </details>
</template>

<style scoped>
.line {
  fill: none;
  stroke: var(--accent);
  stroke-width: 2;
  stroke-linejoin: round;
  stroke-linecap: round;
}
.area {
  fill: var(--accent);
  opacity: 0.1;
}
.marker {
  fill: var(--accent);
  stroke: var(--surface-solid);
  stroke-width: 2;
}
</style>
