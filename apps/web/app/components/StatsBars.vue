<script setup lang="ts">
/**
 * Colonnes autour d'une ligne de zéro : histogramme, jours, heures. Le sens se lit à la position
 * (au-dessus ou sous le zéro) autant qu'à la couleur.
 */
export interface StatsBar {
  key: string
  label: string
  value: number
  tone: 'gain' | 'loss' | 'neutral'
  /** Texte fort de la bulle et de la vue tableau. */
  display: string
  detail: string
}

const props = defineProps<{
  items: StatsBar[]
  title: string
  valueLabel: string
  /** Des effectifs : ni signe ni décimale sur l'axe. */
  counts?: boolean
}>()

const MAX_BAR = 24
const { root, width, active, onKeydown, clear } = useChartNavigation(() => props.items.length)

const font = computed(() => (width.value ? rootFontSize() : 15))
const height = computed(() => 13 * font.value)
const margin = computed(() => ({
  top: 8,
  right: 4,
  bottom: font.value * 1.9,
  left: font.value * 2.8,
}))

const ticks = computed(() => {
  const values = [0, ...props.items.map((item) => item.value)]
  return niceTicks(Math.min(...values), Math.max(...values), 4)
})
const domain = computed(() => [ticks.value[0] ?? 0, ticks.value.at(-1) ?? 1] as const)
const y = (value: number): number => {
  const [min, max] = domain.value
  const inner = height.value - margin.value.top - margin.value.bottom
  return margin.value.top + inner * (1 - (value - min) / (max - min || 1))
}

const slot = computed(
  () => Math.max(width.value - margin.value.left - margin.value.right, 1) / props.items.length,
)
const barWidth = computed(() => Math.max(Math.min(slot.value - 2, MAX_BAR), 2))
const barX = (index: number): number =>
  margin.value.left + slot.value * index + (slot.value - barWidth.value) / 2
const center = (index: number): number => margin.value.left + slot.value * (index + 0.5)

/** Une étiquette sur n, selon la largeur : rien ne se chevauche, même avec un grand texte. */
const every = computed(() => {
  const longest = Math.max(...props.items.map((item) => item.label.length), 1)
  return Math.max(Math.ceil((longest * font.value * 0.62 + 6) / slot.value), 1)
})

function onPointerMove(event: PointerEvent): void {
  const box = (event.currentTarget as Element).getBoundingClientRect()
  const index = Math.floor((event.clientX - box.left - margin.value.left) / slot.value)
  active.value = index >= 0 && index < props.items.length ? index : null
}

const current = computed(() => (active.value === null ? null : props.items[active.value]))
</script>

<template>
  <div ref="root" class="chart">
    <svg
      v-if="width"
      :viewBox="`0 0 ${width} ${height}`"
      :height="height"
      role="img"
      :aria-label="`${title}. Flèches gauche et droite pour parcourir les colonnes.`"
      tabindex="0"
      @pointermove="onPointerMove"
      @pointerleave="clear"
      @blur="clear"
      @keydown="onKeydown"
    >
      <g v-for="tick in ticks" :key="tick">
        <line
          :class="tick === 0 ? 'chart-zero' : 'chart-grid'"
          :x1="margin.left"
          :x2="width - margin.right"
          :y1="y(tick)"
          :y2="y(tick)"
        />
        <text class="chart-axis" :x="margin.left - 8" :y="y(tick)" text-anchor="end" dy="0.35em">
          {{ counts ? tick : formatTick(tick) }}
        </text>
      </g>
      <template v-for="(item, index) in items" :key="item.key">
        <path
          v-if="item.value !== 0"
          class="bar"
          :class="[item.tone, { lifted: active === index }]"
          :d="barPath(barX(index), barWidth, y(0), y(item.value))"
        />
        <text
          v-if="index % every === 0"
          class="chart-axis"
          :x="center(index)"
          :y="height - font * 0.45"
          text-anchor="middle"
        >
          {{ item.label }}
        </text>
      </template>
    </svg>
    <ChartTooltip
      v-if="current && active !== null"
      :x="center(active)"
      :y="margin.top"
      :width="width"
    >
      <strong class="num">{{ current.display }}</strong>
      <div class="muted">{{ current.detail }}</div>
    </ChartTooltip>
  </div>
  <details class="chart-data">
    <summary>Voir les données</summary>
    <div class="table-wrap">
      <table class="data">
        <thead>
          <tr>
            <th scope="col">{{ title }}</th>
            <th scope="col" class="num">{{ valueLabel }}</th>
            <th scope="col">Détail</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="item in items" :key="item.key">
            <td>{{ item.label }}</td>
            <td class="num">{{ item.display }}</td>
            <td>{{ item.detail }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </details>
</template>

<style scoped>
.bar.gain {
  fill: var(--chart-gain);
}
.bar.loss {
  fill: var(--chart-loss);
}
.bar.neutral {
  fill: var(--text-muted);
}
.bar.lifted {
  stroke: var(--text);
  stroke-width: 1;
}
</style>
