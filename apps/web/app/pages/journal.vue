<script setup lang="ts">
import type { JournalPage } from '@tj/shared'

/**
 * Historique des séances, filtré et paginé par l'API. L'adresse porte l'état de la page : le retour
 * depuis une séance retrouve la même page et les mêmes filtres, et une vue se garde en favori.
 */
useHead({ title: 'Journal · Journal de trading' })

const { filters, paging, apiFilters, isHere, FILTER_KEYS, onFilters, resetFilters, queryFor } =
  useJournalFilters()
const route = useRoute()
const router = useRouter()

const result = ref<JournalPage | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)
/** Garde la réponse de la dernière demande : un filtre changé vite ne doit pas être écrasé par l'ancien. */
let lastRequest = 0

async function load(): Promise<void> {
  const request = (lastRequest += 1)
  loading.value = true
  try {
    const page = await api<JournalPage>('/journal', {
      query: { ...apiFilters.value, ...paging.value },
    })
    if (request !== lastRequest) return
    result.value = page
    error.value = null
  } catch (e) {
    if (request === lastRequest)
      error.value = apiErrorMessage(e, 'Impossible de charger le journal.')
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

const results = ref<HTMLElement | null>(null)
async function onPage(page: number): Promise<void> {
  await router.push({ query: queryFor(filters.value, page, paging.value.pageSize) })
  results.value?.scrollIntoView({ block: 'start' })
}
function onPageSize(pageSize: number): void {
  void router.replace({ query: queryFor(filters.value, 1, pageSize) })
}

const narrowed = computed(() =>
  (['instrumentId', 'setupId', 'emotionId', 'direction', 'plan'] as const).some(
    (key) => filters.value[key],
  ),
)
const filtered = computed(
  () => filters.value.period !== 'all' || FILTER_KEYS.some((key) => filters.value[key]),
)
const plural = (count: number, word: string): string => `${count} ${word}${count > 1 ? 's' : ''}`
</script>

<template>
  <section>
    <header class="page-header">
      <h1>Journal</h1>
    </header>
    <p v-if="error" class="alert-error" role="alert">{{ error }}</p>

    <div class="stack">
      <JournalFilterBar
        :model-value="filters"
        @update:model-value="onFilters"
        @reset="resetFilters"
      />

      <article v-if="result" ref="results" class="card results" :aria-busy="loading">
        <template v-if="result.items.length">
          <dl class="totals">
            <div>
              <dt>Séances</dt>
              <dd class="num">{{ result.totals.sessions }}</dd>
            </div>
            <div>
              <dt>Trades</dt>
              <dd class="num">{{ result.totals.trades }}</dd>
            </div>
            <div>
              <dt>Résultat</dt>
              <dd class="num" :class="resultClass(result.totals.totalR)">
                {{ formatR(result.totals.totalR) }}
              </dd>
            </div>
            <div>
              <dt>Montant</dt>
              <dd class="num" :class="resultClass(result.totals.totalPnl)">
                {{ formatMoney(result.totals.totalPnl) }}
              </dd>
            </div>
            <div>
              <dt>Réussite</dt>
              <dd class="num">{{ formatPercent(result.totals.winRate) }}</dd>
            </div>
            <div>
              <dt>Espérance</dt>
              <dd class="num" :class="resultClass(result.totals.expectancyR)">
                {{ formatR(result.totals.expectancyR) }}
              </dd>
            </div>
          </dl>
          <p v-if="narrowed" class="hint scope">
            Résultats calculés sur les seuls trades retenus. Les limites et les notes restent celles
            de la séance entière.
          </p>
          <div class="table-wrap">
            <table class="data">
              <caption class="sr-only">
                Séances du journal, de la plus récente à la plus ancienne
              </caption>
              <thead>
                <tr>
                  <th scope="col">Séance</th>
                  <th scope="col" class="num">Trades</th>
                  <th scope="col" class="num">Résultat</th>
                  <th scope="col" class="num">€</th>
                  <th scope="col" class="num">Plan respecté</th>
                  <th scope="col">Limites</th>
                  <th scope="col">Notes</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="day in result.items"
                  :key="day.sessionDate"
                  class="clickable"
                  tabindex="0"
                  @click="navigateTo(`/jour/${day.sessionDate}`)"
                  @keydown.enter="navigateTo(`/jour/${day.sessionDate}`)"
                >
                  <td>
                    <NuxtLink
                      :to="`/jour/${day.sessionDate}`"
                      class="day-link capitalize-first"
                      @click.stop
                      >{{ formatDateWithYear(day.sessionDate) }}</NuxtLink
                    >
                  </td>
                  <td class="num">{{ day.summary.tradeCount }}</td>
                  <td class="num" :class="resultClass(day.summary.totalR)">
                    {{ formatR(day.summary.totalR) }}
                  </td>
                  <td class="num" :class="resultClass(day.summary.totalPnl)">
                    {{ formatMoney(day.summary.totalPnl) }}
                  </td>
                  <td class="num">{{ formatPercent(day.summary.followedPlanRate) }}</td>
                  <td>
                    <LimitBadge label="Perte" :ok="day.summary.dailyLossLimitRespected" />
                    <LimitBadge label="Nb" :ok="day.summary.maxTradesRespected" />
                  </td>
                  <td>
                    <span v-if="day.hasPlan" class="badge">Plan</span>
                    <span v-if="day.hasReview" class="badge">Bilan</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <AppPagination
            :page="result.page"
            :page-count="result.pageCount"
            :page-size="result.pageSize"
            :total="result.totals.sessions"
            @page="onPage"
            @page-size="onPageSize"
          />
        </template>
        <p v-else-if="filtered" class="muted empty">Aucune séance ne correspond à ces filtres.</p>
        <p v-else class="muted empty">
          Aucune séance pour l’instant. Commence par
          <NuxtLink :to="`/jour/${todayIso()}`">la séance du jour</NuxtLink>.
        </p>
      </article>
    </div>

    <!-- Annonce le résultat d'un filtre : sans cela, rien ne dit à un lecteur d'écran que la liste a changé. -->
    <p class="sr-only" role="status">
      <template v-if="result">
        {{ plural(result.totals.sessions, 'séance') }}, {{ plural(result.totals.trades, 'trade') }}
      </template>
    </p>
  </section>
</template>

<style scoped>
.results {
  scroll-margin-top: 96px;
}
.results[aria-busy='true'] {
  opacity: 0.7;
}
.totals {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(8rem, 100%), 1fr));
  gap: var(--space-3) var(--space-4);
  margin: 0 0 var(--space-4);
}
dt {
  font-size: var(--text-sm);
  color: var(--text-muted);
}
dd {
  margin: 0;
  font-size: 1.1rem;
  font-weight: 700;
}
.scope {
  margin: 0 0 var(--space-4);
}
.empty {
  margin: 0;
}
.day-link {
  color: var(--text);
  text-decoration: none;
  font-weight: 600;
}
td .badge + .badge {
  margin-left: var(--space-1);
}
</style>
