<script setup lang="ts">
import { MARKET_SIGNAL_LABELS, type MarketReview } from '@tj/shared'
import type { StatsBar } from '~/components/StatsBars.vue'

/**
 * Erreurs récurrentes de lecture du marché, sur les mêmes filtres que la page. La première analyse d'un long
 * historique se fait par étapes (l'API borne les bougies récupérées par appel) : on enchaîne les appels tant
 * que l'analyse progresse.
 */
const props = defineProps<{ filters: Record<string, string> }>()

const review = ref<MarketReview | null>(null)
const error = ref<string | null>(null)
const loading = ref(false)
/** Garde-fou : la boucle s'arrête si une étape n'avance plus (source en panne, par exemple). */
const MAX_STEPS = 20
let lastRequest = 0

async function load(): Promise<void> {
  const request = (lastRequest += 1)
  loading.value = true
  error.value = null
  try {
    let previousPending = Number.POSITIVE_INFINITY
    for (let step = 0; step < MAX_STEPS; step += 1) {
      const result = await api<MarketReview>('/stats/market', { query: props.filters })
      if (request !== lastRequest) return
      review.value = result
      if (result.pending === 0 || result.pending >= previousPending) break
      previousPending = result.pending
    }
  } catch (e) {
    if (request === lastRequest)
      error.value = apiErrorMessage(e, 'Impossible d’analyser le marché.')
  } finally {
    if (request === lastRequest) loading.value = false
  }
}
watch(() => props.filters, load, { immediate: true, deep: true })

/** Un signal rare ne doit pas s'afficher « 0 % » : il existe, même sur un trade. */
const share = (value: number): string =>
  value > 0 && value < 0.005 ? 'moins de 1 %' : formatPercent(value)

const costs = computed<StatsBar[]>(() =>
  (review.value?.signals ?? []).flatMap((group) =>
    group.costR === null
      ? []
      : [
          {
            key: group.signal,
            label: MARKET_SIGNAL_LABELS[group.signal],
            value: group.costR,
            tone: group.costR < 0 ? 'loss' : group.costR > 0 ? 'gain' : 'neutral',
            display: `${formatR(group.costR)} par trade`,
            detail: `${group.count} trade(s), ${share(group.share)} des trades analysés`,
          },
        ],
  ),
)

const others = computed(() => {
  const value = review.value
  if (!value) return []
  return [
    { count: value.noSymbol, text: 'sans symbole marché', link: '/settings' },
    { count: value.unreliable, text: 'aux bougies peu fiables', link: null },
    { count: value.unavailable, text: 'sans source disponible', link: null },
  ].filter(({ count }) => count > 0)
})
</script>

<template>
  <div class="market-review" :aria-busy="loading">
    <div class="section-title">
      <h2>Lecture du marché</h2>
      <span class="hint">Les signaux de l’analyse de chaque trade, et ce qu’ils te coûtent.</span>
    </div>
    <p v-if="error" class="alert-error" role="alert">{{ error }}</p>

    <template v-if="review">
      <p class="coverage" aria-live="polite">
        {{ review.analysed }} trade(s) analysé(s) sur {{ review.closedTrades }} clôturé(s)
        <template v-if="review.pending > 0">
          · {{ review.pending }} en attente des bougies
          <button v-if="!loading" type="button" class="btn btn-ghost btn-sm" @click="load">
            Continuer l’analyse
          </button>
          <span v-else class="muted">(analyse en cours…)</span>
        </template>
      </p>
      <p v-if="others.length" class="hint">
        Non analysés :
        <template v-for="(item, index) in others" :key="item.text"
          >{{ index > 0 ? ', ' : ' '
          }}<NuxtLink v-if="item.link" :to="item.link">{{ item.count }} {{ item.text }}</NuxtLink
          ><template v-else>{{ item.count }} {{ item.text }}</template></template
        >.
      </p>

      <p v-if="review.analysed > 0 && review.signals.length === 0" class="gain">
        Aucun signal sur les trades analysés.
      </p>

      <template v-if="review.signals.length">
        <!-- Sur un écran étroit, les noms des signaux ne tiennent pas sous les barres : le tableau suffit. -->
        <div v-if="costs.length" class="cost-chart">
          <StatsBars
            :items="costs"
            title="Signal"
            value-label="Écart de R moyen avec les autres trades"
          />
        </div>
        <div class="table-wrap">
          <table class="data">
            <thead>
              <tr>
                <th>Signal</th>
                <th class="num">Fréquence</th>
                <th class="num">R moyen</th>
                <th class="num">Autres trades</th>
                <th class="num">Écart</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="group in review.signals" :key="group.signal">
                <td>
                  <details>
                    <summary>{{ MARKET_SIGNAL_LABELS[group.signal] }}</summary>
                    <ul
                      class="examples"
                      :aria-label="`Trades récents : ${MARKET_SIGNAL_LABELS[group.signal]}`"
                    >
                      <li v-for="trade in group.trades" :key="trade.id">
                        <NuxtLink :to="`/analyse/${trade.sessionDate}/${trade.id}`">
                          {{ formatShortDate(trade.sessionDate) }} · {{ trade.instrumentSymbol }}
                        </NuxtLink>
                        <span class="num" :class="resultClass(trade.rMultiple)">
                          {{ formatR(trade.rMultiple) }}
                        </span>
                      </li>
                    </ul>
                  </details>
                </td>
                <td class="num">{{ group.count }} ({{ share(group.share) }})</td>
                <td class="num" :class="resultClass(group.averageR)">
                  {{ formatR(group.averageR) }}
                </td>
                <td class="num">{{ formatR(group.averageROthers) }}</td>
                <td class="num" :class="resultClass(group.costR)">{{ formatR(group.costR) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p class="hint">
          Écart : R moyen des trades qui portent le signal, moins celui des autres. Une corrélation
          sur ton historique, pas une preuve : sur peu de trades, elle peut tenir du hasard.
        </p>
      </template>
    </template>
    <p v-else-if="loading" class="muted">Analyse du marché…</p>
  </div>
</template>

<style scoped>
.market-review {
  display: grid;
  gap: var(--space-4);
}
.market-review .section-title,
.market-review p {
  margin: 0;
}
.coverage {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.examples {
  display: grid;
  gap: var(--space-1);
  margin: var(--space-2) 0 0;
  padding: 0;
  list-style: none;
}
.examples li {
  display: flex;
  justify-content: space-between;
  gap: var(--space-4);
}
@container page (max-width: 40rem) {
  .cost-chart {
    display: none;
  }
}
summary {
  cursor: pointer;
  font-weight: 600;
}
</style>
