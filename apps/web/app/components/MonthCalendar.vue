<script setup lang="ts">
import type { DayListItem } from '@tj/shared'

/**
 * Calendrier de navigation entre séances.
 * Chaque jour est teinté selon son résultat (vert/rouge, intensité selon les R) ; un point signale des
 * notes sans trade. Clavier : flèches (jour/semaine), Page préc./suiv. (mois), Entrée (ouvrir).
 */
const props = defineProps<{ selected: string }>()

const { load, byDate, errors } = useMonthDays()
const month = ref(monthOf(props.selected))
watch(
  () => props.selected,
  (date) => (month.value = monthOf(date)),
)
watch(month, (m) => load(m), { immediate: true })

const today = computed(() => todayIso())
const cells = computed(() => monthGrid(month.value))
const days = computed(() => byDate(month.value))
const WEEKDAYS = ['L', 'M', 'M', 'J', 'V', 'S', 'D'] as const

/** Teinte proportionnelle au résultat, plafonnée à ±3R ; 8 % au plus pour que le chiffre tienne 4,5:1, le contour marque le signe. */
function tint(day: DayListItem | undefined): Record<string, string> {
  if (!day || day.summary.closedCount === 0) return {}
  const r = day.summary.totalR
  const strength = Math.min(Math.abs(r) / 3, 1)
  const color = r >= 0 ? 'var(--gain)' : 'var(--loss)'
  return {
    '--cell-bg': `color-mix(in srgb, ${color} ${Math.round(4 + strength * 4)}%, transparent)`,
    '--cell-rim': `color-mix(in srgb, ${color} ${Math.round(35 + strength * 45)}%, transparent)`,
  }
}

function label(date: string, day: DayListItem | undefined): string {
  const parts = [formatLongDate(date)]
  if (date === today.value) parts.push('aujourd’hui')
  if (day?.summary.tradeCount)
    parts.push(`${day.summary.tradeCount} trade(s), ${formatR(day.summary.totalR)}`)
  else if (day?.hasPlan || day?.hasReview) parts.push('notes sans trade')
  return parts.join(', ')
}

// Navigation au clavier : le focus se déplace de jour en jour, et change de mois si besoin.
const focused = ref(props.selected)
watch(
  () => props.selected,
  (date) => (focused.value = date),
)
const grid = ref<HTMLElement | null>(null)

async function moveFocus(delta: number, unit: 'day' | 'month' = 'day'): Promise<void> {
  const target =
    unit === 'day'
      ? shiftDate(focused.value, delta)
      : `${shiftMonth(monthOf(focused.value), delta)}-${focused.value.slice(8)}`
  // Un 31 n'existe pas dans tous les mois : on se rabat sur le dernier jour du mois visé.
  const safe = isValidIsoDate(target) ? target : monthBounds(monthOf(target)).to
  focused.value = safe
  month.value = monthOf(safe)
  await nextTick()
  grid.value?.querySelector<HTMLButtonElement>(`[data-date="${safe}"]`)?.focus()
}

function onKeydown(event: KeyboardEvent): void {
  const moves: Record<string, () => Promise<void>> = {
    ArrowLeft: () => moveFocus(-1),
    ArrowRight: () => moveFocus(1),
    ArrowUp: () => moveFocus(-7),
    ArrowDown: () => moveFocus(7),
    PageUp: () => moveFocus(-1, 'month'),
    PageDown: () => moveFocus(1, 'month'),
  }
  const move = moves[event.key]
  if (move) {
    event.preventDefault()
    void move()
  }
}

const monthStats = computed(() => {
  const traded = [...days.value.values()].filter((d) => d.summary.closedCount > 0)
  const best = traded.reduce<DayListItem | null>(
    (a, d) => (!a || d.summary.totalR > a.summary.totalR ? d : a),
    null,
  )
  const worst = traded.reduce<DayListItem | null>(
    (a, d) => (!a || d.summary.totalR < a.summary.totalR ? d : a),
    null,
  )
  return {
    totalR: traded.reduce((s, d) => s + d.summary.totalR, 0),
    totalPnl: traded.reduce((s, d) => s + d.summary.totalPnl, 0),
    sessions: traded.length,
    winning: traded.filter((d) => d.summary.totalR > 0).length,
    losing: traded.filter((d) => d.summary.totalR < 0).length,
    best: best && best.summary.totalR > 0 ? best : null,
    worst: worst && worst.summary.totalR < 0 ? worst : null,
  }
})
</script>

<template>
  <section class="calendar card" aria-label="Calendrier des séances">
    <header class="cal-header">
      <button
        class="btn btn-ghost btn-sm"
        type="button"
        aria-label="Mois précédent"
        @click="month = shiftMonth(month, -1)"
      >
        ←
      </button>
      <h2 class="capitalize-first">{{ formatMonthYear(month) }}</h2>
      <button
        class="btn btn-ghost btn-sm"
        type="button"
        aria-label="Mois suivant"
        @click="month = shiftMonth(month, 1)"
      >
        →
      </button>
    </header>

    <div class="weekdays" aria-hidden="true">
      <span v-for="(d, i) in WEEKDAYS" :key="i">{{ d }}</span>
    </div>

    <div ref="grid" class="grid" @keydown="onKeydown">
      <NuxtLink
        v-for="cell in cells"
        :key="cell.date"
        :to="`/jour/${cell.date}`"
        :data-date="cell.date"
        class="cell"
        :class="{
          outside: !cell.inMonth,
          weekend: cell.isWeekend,
          today: cell.date === today,
          selected: cell.date === selected,
          traded: (days.get(cell.date)?.summary.closedCount ?? 0) > 0,
        }"
        :style="tint(days.get(cell.date))"
        :tabindex="cell.date === focused ? 0 : -1"
        :aria-label="label(cell.date, days.get(cell.date))"
        :aria-current="cell.date === selected ? 'date' : undefined"
        @focus="focused = cell.date"
      >
        <span class="num-day">{{ cell.day }}</span>
        <span v-if="days.get(cell.date)?.summary.closedCount" class="r num">
          {{ formatNumber(days.get(cell.date)!.summary.totalR, 1) }}
        </span>
        <span
          v-else-if="days.get(cell.date)?.hasPlan || days.get(cell.date)?.hasReview"
          class="dot"
          aria-hidden="true"
        />
      </NuxtLink>
    </div>

    <p v-if="errors[month]" class="field-error" role="alert">{{ errors[month] }}</p>

    <dl class="stats">
      <div>
        <dt>Résultat du mois</dt>
        <dd class="num" :class="resultClass(monthStats.totalR)">
          {{ formatR(monthStats.totalR) }}
        </dd>
        <dd class="num sub" :class="resultClass(monthStats.totalPnl)">
          {{ formatMoney(monthStats.totalPnl) }}
        </dd>
      </div>
      <div>
        <dt>Séances tradées</dt>
        <dd class="num">{{ monthStats.sessions }}</dd>
        <dd class="sub">
          <span class="gain no-signal">{{ monthStats.winning }} ▲</span> ·
          <span class="loss no-signal">{{ monthStats.losing }} ▼</span>
        </dd>
      </div>
      <div v-if="monthStats.best">
        <dt>Meilleure séance</dt>
        <dd>
          <NuxtLink :to="`/jour/${monthStats.best.sessionDate}`" class="capitalize-first">{{
            formatShortDate(monthStats.best.sessionDate)
          }}</NuxtLink>
          <span class="gain num">{{ formatR(monthStats.best.summary.totalR) }}</span>
        </dd>
      </div>
      <div v-if="monthStats.worst">
        <dt>Pire séance</dt>
        <dd>
          <NuxtLink :to="`/jour/${monthStats.worst.sessionDate}`" class="capitalize-first">{{
            formatShortDate(monthStats.worst.sessionDate)
          }}</NuxtLink>
          <span class="loss num">{{ formatR(monthStats.worst.summary.totalR) }}</span>
        </dd>
      </div>
    </dl>
  </section>
</template>

<style scoped>
.calendar {
  padding: var(--space-5);
}
.cal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--space-4);
}
.cal-header h2 {
  margin: 0;
  font-size: 1rem;
}
.weekdays,
.grid {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 4px;
  container-type: inline-size;
}
.weekdays span {
  text-align: center;
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-muted);
  padding-bottom: var(--space-2);
}
.cell {
  position: relative;
  display: grid;
  place-items: center;
  align-content: center;
  aspect-ratio: var(--calendar-cell-ratio);
  /* Calé sur la largeur d'une case : à 200 %, le résultat ne doit pas déborder sur la case voisine.
     13 px sauf dézoom choisi dans le profil, où la case rétrécit avec le texte. */
  --result-size: max(calc(13px * min(1, var(--text-scale))), min(0.875rem, 4.6cqw));
  /* Le jour et son résultat, contour compris : toutes les lignes gardent la même hauteur, d'un mois à l'autre. */
  min-height: calc(1em + var(--result-size) + 2px);
  border-radius: var(--radius-sm);
  background: var(--cell-bg, transparent);
  color: var(--text);
  text-decoration: none;
  font-size: 0.9375rem;
  font-weight: 600;
  line-height: 1;
  border: 1px solid var(--cell-rim, transparent);
}
.cell:hover {
  border-color: var(--border);
}
.cell:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.cell.outside {
  opacity: 0.35;
}
.cell.weekend:not(.traded, .selected) {
  color: var(--text-muted);
}
.cell.today {
  border-color: var(--accent);
}
.cell.selected {
  background: var(--accent-fill);
  color: var(--accent-contrast);
}
.cell.selected .r {
  color: var(--accent-contrast);
}
.r {
  font-size: var(--result-size);
  font-weight: 700;
}
.dot {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--text-muted);
  margin-top: 2px;
}
.stats {
  display: grid;
  gap: var(--space-4);
  margin: var(--space-5) 0 0;
  padding-top: var(--space-5);
  border-top: 1px solid var(--border);
}
.stats dt {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-muted);
}
.stats dd {
  margin: 0;
  font-weight: 700;
}
.stats dd.sub {
  font-weight: 400;
  font-size: var(--text-sm);
}
.stats a {
  color: var(--text);
}
.stats dd:has(a) {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
/* Desktop : plus compact, pour tenir dans la fenêtre avec les sessions. */
@container page (min-width: 69rem) {
  .calendar {
    padding: var(--space-4);
  }
  .cal-header {
    margin-bottom: var(--space-2);
  }
  .weekdays span {
    padding-bottom: var(--space-1);
  }
  .stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: var(--space-3);
    margin-top: var(--space-3);
    padding-top: var(--space-3);
  }
}
</style>
