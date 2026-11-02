<script setup lang="ts">
import type { Statistics } from '@tj/shared'

/** Année glissante par semaines, lundi en haut. L'intensité suit le résultat, plafonnée à ±3R. */
const props = defineProps<{ days: Statistics['byDay']; endDate: string }>()

const WEEKS = 53
const MAX_R = 3
const WEEKDAYS = ['L', '', 'M', '', 'V', '', 'D']

const byDate = computed(() => new Map(props.days.map((day) => [day.sessionDate, day])))

const cells = computed(() => {
  // On finit sur le dimanche de la dernière semaine : les colonnes restent des semaines entières.
  const weekday = (new Date(`${props.endDate}T12:00:00Z`).getUTCDay() + 6) % 7
  const end = shiftDate(props.endDate, 6 - weekday)
  return Array.from({ length: WEEKS * 7 }, (_, index) => {
    const date = shiftDate(end, index - WEEKS * 7 + 1)
    return { date, day: byDate.value.get(date), future: date > props.endDate }
  })
})

/** Mois repérés sur la semaine où ils commencent. */
const months = computed(() => {
  const labels: { column: number; label: string }[] = []
  for (let week = 0; week < WEEKS; week += 1) {
    const first = cells.value[week * 7]!.date
    if (week === 0 || Number(first.slice(8)) <= 7) {
      labels.push({
        column: week + 1,
        label: new Intl.DateTimeFormat('fr-FR', { month: 'short' }).format(
          new Date(`${first}T12:00:00`),
        ),
      })
    }
  }
  // La première colonne tombe souvent en plein mois : son étiquette chevaucherait la suivante.
  return labels[1] && labels[1].column < 4 ? labels.slice(1) : labels
})

function tint(r: number): Record<string, string> {
  const strength = Math.min(Math.abs(r) / MAX_R, 1)
  const color = r >= 0 ? 'var(--chart-gain)' : 'var(--chart-loss)'
  return {
    background: `color-mix(in srgb, ${color} ${Math.round(35 + strength * 65)}%, transparent)`,
  }
}

const label = (date: string, day: Statistics['byDay'][number] | undefined): string =>
  day
    ? `${formatLongDate(date)} : ${formatR(day.totalR)}, ${formatMoney(day.totalPnl)}, ${day.closedTrades} trade(s)`
    : formatLongDate(date)

const scroller = ref<HTMLElement | null>(null)
// Sur téléphone, la grille défile : on part des semaines les plus récentes.
watch(
  scroller,
  (element) => {
    if (element) element.scrollLeft = element.scrollWidth
  },
  { flush: 'post' },
)

const hovered = ref<{ text: string; x: number; y: number; width: number } | null>(null)
function onOver(event: PointerEvent, text: string): void {
  const chart = scroller.value?.parentElement?.getBoundingClientRect()
  const cell = (event.currentTarget as Element).getBoundingClientRect()
  if (chart) {
    hovered.value = {
      text,
      x: cell.left - chart.left + cell.width / 2,
      y: cell.top - chart.top + cell.height + 4,
      width: chart.width,
    }
  }
}
</script>

<template>
  <div class="chart">
    <div
      ref="scroller"
      class="scroller"
      tabindex="0"
      role="group"
      aria-label="Carte annuelle des séances, à faire défiler"
    >
      <div class="layout">
        <div class="days" aria-hidden="true">
          <span class="chart-label" />
          <span v-for="(day, index) in WEEKDAYS" :key="index" class="chart-label">{{ day }}</span>
        </div>
        <div class="weeks">
          <div class="months" aria-hidden="true">
            <span
              v-for="item in months"
              :key="item.column"
              class="chart-label"
              :style="{ gridColumn: `${item.column} / span 4` }"
              >{{ item.label }}</span
            >
          </div>
          <div class="grid">
            <template v-for="cell in cells" :key="cell.date">
              <NuxtLink
                v-if="cell.day"
                class="cell"
                :to="`/jour/${cell.date}`"
                tabindex="-1"
                :style="tint(cell.day.totalR)"
                :aria-label="label(cell.date, cell.day)"
                @pointerenter="onOver($event, label(cell.date, cell.day))"
                @pointerleave="hovered = null"
              />
              <span v-else class="cell empty" :class="{ future: cell.future }" />
            </template>
          </div>
        </div>
      </div>
    </div>
    <ChartTooltip v-if="hovered" :x="hovered.x" :y="hovered.y" :width="hovered.width">
      {{ hovered.text }}
    </ChartTooltip>
  </div>
  <div class="legend" aria-hidden="true">
    <span>Perte</span>
    <i class="swatch" :style="tint(-3)" />
    <i class="swatch" :style="tint(-1)" />
    <i class="swatch neutral" />
    <i class="swatch" :style="tint(1)" />
    <i class="swatch" :style="tint(3)" />
    <span>Gain</span>
  </div>
</template>

<style scoped>
.scroller {
  overflow-x: auto;
  padding-bottom: var(--space-2);
}
.layout {
  display: flex;
  gap: var(--space-2);
  /* Pleine largeur quand la place suffit ; sur téléphone, on garde des cases lisibles et on défile. */
  min-width: calc(53 * (0.95rem + 3px) + 2rem);
}
.days {
  display: grid;
  grid-template-rows: 1.4rem repeat(7, 1fr);
  gap: 3px;
}
.chart-label {
  color: var(--text-muted);
  font-size: var(--text-sm);
  line-height: 1.2;
  white-space: nowrap;
}
.weeks {
  flex: 1;
  min-width: 0;
}
.months,
.grid {
  display: grid;
  grid-template-columns: repeat(53, minmax(0, 1fr));
  gap: 3px;
}
.months {
  height: 1.4rem;
}
.grid {
  grid-auto-flow: column;
  grid-template-rows: repeat(7, auto);
  margin-top: 3px;
}
.cell {
  aspect-ratio: 1;
  border-radius: 3px;
}
.cell.empty {
  background: var(--surface-2);
}
.cell.future {
  background: transparent;
}
.legend {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 3px;
  margin-top: var(--space-2);
  color: var(--text-muted);
  font-size: var(--text-sm);
}
.legend span:first-child {
  margin-right: var(--space-1);
}
.legend span:last-child {
  margin-left: var(--space-1);
}
.swatch {
  width: 0.95rem;
  height: 0.95rem;
  border-radius: 3px;
}
.swatch.neutral {
  background: var(--surface-2);
}
</style>
