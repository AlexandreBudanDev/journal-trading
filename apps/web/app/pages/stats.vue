<script setup lang="ts">
import type { Statistics } from '@tj/shared'
import type { StatsBar } from '~/components/StatsBars.vue'

/** Tableau de bord : mêmes filtres que le Journal, une question de trading par carte. */
useHead({ title: 'Statistiques · Journal de trading' })

const { filters, apiFilters, isHere, onFilters, resetFilters } = useJournalFilters()
const route = useRoute()

const stats = ref<Statistics | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)
let lastRequest = 0

async function load(): Promise<void> {
  const request = (lastRequest += 1)
  loading.value = true
  try {
    const result = await api<Statistics>('/stats', {
      query: {
        ...apiFilters.value,
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
    })
    if (request !== lastRequest) return
    stats.value = result
    error.value = null
  } catch (e) {
    if (request === lastRequest) {
      error.value = apiErrorMessage(e, 'Impossible de charger les statistiques.')
    }
  } finally {
    if (request === lastRequest) loading.value = false
  }
}

watch(
  () => route.query,
  () => {
    if (isHere()) void load()
  },
  { immediate: true },
)

const overview = computed(() => stats.value?.overview)
const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']

const toBar = (
  key: string,
  label: string,
  r: number,
  trades: number,
  win: number | null,
): StatsBar => ({
  key,
  label,
  value: r,
  tone: r > 0 ? 'gain' : r < 0 ? 'loss' : 'neutral',
  display: formatR(r),
  detail: `${trades} trade(s), réussite ${formatPercent(win)}`,
})

const distribution = computed<StatsBar[]>(() => {
  const bins = stats.value?.distribution ?? []
  return bins.map((bin, index) => ({
    key: String(bin.center),
    label: formatTick(bin.center),
    value: bin.count,
    tone: bin.center > 0 ? 'gain' : bin.center < 0 ? 'loss' : 'neutral',
    display: `${bin.count} trade(s)`,
    detail:
      index === 0
        ? `Moins de ${formatTick(bin.to)} R`
        : index === bins.length - 1
          ? `À partir de ${formatTick(bin.from)} R`
          : `De ${formatTick(bin.from)} à ${formatTick(bin.to)} R`,
  }))
})

const weekdays = computed<StatsBar[]>(() =>
  WEEKDAYS.map((label, index) => {
    const group = stats.value?.groups.weekday.find((item) => item.key === String(index))
    return toBar(
      String(index),
      label,
      group?.totalR ?? 0,
      group?.closedTrades ?? 0,
      group?.winRate ?? null,
    )
  }),
)

/** De la première à la dernière heure tradée : les nuits vides écraseraient le graphique. */
const hours = computed<StatsBar[]>(() => {
  const groups = stats.value?.groups.hour ?? []
  if (!groups.length) return []
  const present = groups.map((group) => Number(group.key))
  const bars: StatsBar[] = []
  for (let hour = Math.min(...present); hour <= Math.max(...present); hour += 1) {
    const group = groups.find((item) => item.key === String(hour))
    bars.push(
      toBar(
        String(hour),
        `${hour} h`,
        group?.totalR ?? 0,
        group?.closedTrades ?? 0,
        group?.winRate ?? null,
      ),
    )
  }
  return bars
})

const heatmapEnd = computed(() => {
  const to = (apiFilters.value as { to?: string }).to
  return to && to < todayIso() ? to : todayIso()
})

const filtered = computed(
  () =>
    filters.value.period !== 'all' ||
    Object.entries(filters.value).some(([key, value]) => key !== 'period' && value),
)
</script>

<template>
  <section>
    <header class="page-header">
      <h1>Statistiques</h1>
      <p v-if="overview?.openTrades" class="hint open-note">
        {{ overview.openTrades }} trade(s) ouvert(s), non comptés
      </p>
    </header>
    <p v-if="error" class="alert-error" role="alert">{{ error }}</p>

    <div class="stack">
      <JournalFilterBar
        :model-value="filters"
        @update:model-value="onFilters"
        @reset="resetFilters"
      />

      <template v-if="stats && overview && overview.closedTrades > 0">
        <div class="tiles" :aria-busy="loading">
          <div class="tile surface">
            <span class="label">Résultat</span>
            <span class="value" :class="resultClass(overview.totalR)">{{
              formatR(overview.totalR)
            }}</span>
            <span class="sub">{{ formatMoney(overview.totalPnl) }}</span>
          </div>
          <div class="tile surface">
            <span class="label">Espérance</span>
            <span class="value" :class="resultClass(overview.expectancyR)">{{
              formatR(overview.expectancyR)
            }}</span>
            <span class="sub">par trade, sur {{ overview.closedTrades }}</span>
          </div>
          <div class="tile surface">
            <span class="label">Réussite</span>
            <span class="value">{{ formatPercent(overview.winRate) }}</span>
            <span class="sub">
              gain moyen {{ formatR(overview.averageWinR) }}, perte
              {{ formatR(overview.averageLossR) }}
            </span>
          </div>
          <div class="tile surface">
            <span class="label">Profit factor</span>
            <span class="value">{{ formatNumber(overview.profitFactor, 2) }}</span>
            <span class="sub">gains divisés par pertes</span>
          </div>
          <div class="tile surface">
            <span class="label">Baisse maximale</span>
            <span class="value">{{ formatNumber(-overview.maxDrawdownR, 2) }} R</span>
            <span class="sub">depuis un sommet</span>
          </div>
          <div class="tile surface">
            <span class="label">Meilleur et pire trade</span>
            <span class="value pair">{{ formatR(overview.bestTradeR) }}</span>
            <span class="sub">pire {{ formatR(overview.worstTradeR) }}</span>
          </div>
          <div class="tile surface">
            <span class="label">Plus longues séries</span>
            <span class="value"
              >{{ overview.longestWinStreak }} ▲ {{ overview.longestLossStreak }} ▼</span
            >
            <span class="sub">trades gagnants, puis perdants</span>
          </div>
          <div class="tile surface">
            <span class="label">Séances</span>
            <span class="value">{{ overview.tradedDays }}</span>
            <span class="sub"
              >{{ overview.winningDays }} gagnantes, {{ overview.losingDays }} perdantes</span
            >
          </div>
        </div>

        <article class="card">
          <div class="section-title"><h2>Courbe des R</h2></div>
          <StatsEquityChart :points="stats.equity" />
        </article>

        <div class="columns">
          <article class="card">
            <div class="section-title"><h2>Répartition des résultats</h2></div>
            <StatsBars :items="distribution" title="Résultat en R" value-label="Trades" counts />
          </article>
          <article class="card">
            <StatsPlanCompare :groups="stats.groups.plan" />
          </article>
          <article class="card">
            <div class="section-title"><h2>Par jour de la semaine</h2></div>
            <StatsBars :items="weekdays" title="Jour" value-label="Résultat" />
          </article>
          <article class="card">
            <div class="section-title"><h2>Par heure d’entrée</h2></div>
            <StatsBars :items="hours" title="Heure" value-label="Résultat" />
          </article>
        </div>

        <article class="card">
          <div class="section-title">
            <h2>Année en un coup d’œil</h2>
            <NuxtLink to="/journal" class="hint">Détail dans le Journal</NuxtLink>
          </div>
          <StatsHeatmap :days="stats.byDay" :end-date="heatmapEnd" />
        </article>

        <article class="card">
          <StatsBreakdown :groups="stats.groups" />
        </article>

        <article class="card">
          <StatsMarketReview :filters="apiFilters" />
        </article>
      </template>

      <article v-else-if="stats" class="card">
        <p v-if="filtered" class="muted empty">Aucun trade clôturé ne correspond à ces filtres.</p>
        <p v-else class="muted empty">
          Les statistiques apparaîtront avec ton premier trade clôturé. Commence par
          <NuxtLink :to="`/jour/${todayIso()}`">la séance du jour</NuxtLink>.
        </p>
      </article>
    </div>

    <p class="sr-only" role="status">
      <template v-if="overview">{{ overview.closedTrades }} trades clôturés analysés</template>
    </p>
  </section>
</template>

<style scoped>
.open-note {
  margin: 0;
}
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(13rem, 100%), 1fr));
  gap: var(--space-4);
}
/* Deux lignes de quatre : huit tuiles en auto-fit en laissaient une seule sur sa ligne. */
@container page (min-width: 58rem) {
  .tiles {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }
}
.tile {
  display: grid;
  align-content: start;
  gap: var(--space-1);
  padding: var(--tile-padding);
}
.label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-muted);
}
.value {
  font-size: 1.5rem;
  font-weight: 800;
}
.sub {
  font-size: var(--text-sm);
  font-weight: 550;
  color: var(--text-muted);
}
.columns {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-6);
}
@container page (min-width: 58rem) {
  .columns {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.empty {
  margin: 0;
}
</style>
