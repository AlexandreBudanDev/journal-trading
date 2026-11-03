<script setup lang="ts">
import {
  MARKET_SIGNAL_LABELS,
  REVIEW_ASPECT_LABELS,
  REVIEW_RATING_LABELS,
  type DayView,
  type TradeCandles,
  type TradeReview,
} from '@tj/shared'

/** Analyse d'un trade : le marché autour de l'entrée, les faits établis par l'app et ta décision. */
const route = useRoute()
const sessionDate = computed(() => String(route.params.date))
const tradeId = computed(() => String(route.params.id))

const { ensureLoaded, setupsById, emotionsById } = useReferentials()
const view = ref<DayView | null>(null)
const market = ref<TradeCandles | null>(null)
const loadError = ref<string | null>(null)
const marketError = ref<string | null>(null)
const review = ref<TradeReview | null>(null)
const reviewError = ref<string | null>(null)

const trade = computed(() => view.value?.trades.find(({ id }) => id === tradeId.value) ?? null)

async function load(): Promise<void> {
  if (!isValidIsoDate(route.params.date)) {
    loadError.value = 'Date de séance invalide.'
    return
  }
  loadError.value = null
  marketError.value = null
  try {
    const [day] = await Promise.all([api<DayView>(`/days/${sessionDate.value}`), ensureLoaded()])
    view.value = day
  } catch (error) {
    loadError.value = apiErrorMessage(error, 'Impossible de charger la séance.')
    return
  }
  if (!trade.value) return
  // Indépendants : un retour de Claude s'affiche même si la source de marché est en panne.
  await Promise.all([
    api<TradeCandles>(`/trades/${tradeId.value}/candles`)
      .then((value) => (market.value = value))
      .catch((error: unknown) => {
        marketError.value = apiErrorMessage(error, 'Impossible de charger le marché.')
      }),
    api<TradeReview | null>(`/trades/${tradeId.value}/review`)
      .then((value) => (review.value = value))
      .catch((error: unknown) => {
        reviewError.value = apiErrorMessage(error, 'Impossible de charger le retour de Claude.')
      }),
  ])
}
watch([sessionDate, tradeId], load, { immediate: true })

async function deleteReview(): Promise<void> {
  try {
    await api(`/trades/${tradeId.value}/review`, { method: 'DELETE' })
    review.value = null
  } catch (error) {
    reviewError.value = apiErrorMessage(error, 'Suppression impossible.')
  }
}

const RATING_BADGES = { good: 'badge-gain', ok: '', improve: 'badge-loss' } as const

useHead(() => ({
  title: `Analyse ${trade.value?.instrumentSymbol ?? ''} · ${formatShortDate(sessionDate.value)} · Journal de trading`,
}))

const facts = computed(() => market.value?.facts ?? null)
const beforeSentences = computed(() =>
  facts.value && trade.value ? beforeEntrySentences(facts.value, trade.value.direction) : [],
)
const afterSentences = computed(() => (facts.value ? afterEntrySentences(facts.value) : []))

/** Pourquoi il n'y a pas de faits, quand il n'y en a pas : la personne doit savoir quoi faire. */
const marketNotice = computed(() => {
  const value = market.value
  if (!value) return null
  if (value.status === 'no_symbol')
    return 'Cet actif n’est relié à aucun symbole marché : renseigne-le dans Réglages pour voir le graphique.'
  if (value.status === 'unavailable')
    return 'La source de marché ne répond pas pour l’instant : réessaie plus tard.'
  if (value.candles.length === 0) return 'Aucune bougie pour cette période : marché fermé ?'
  if (value.offset === null)
    return 'Aucune bougie ne couvre l’heure d’entrée : graphique indicatif, sans analyse.'
  if (!value.reliable)
    return `Écart de ${formatNumber(value.gapPercent, 2)} % entre ton prix et la source : graphique indicatif, sans analyse.`
  return null
})
</script>

<template>
  <div class="analysis">
    <NuxtLink :to="`/jour/${sessionDate}`" class="back"
      >← Séance du {{ formatShortDate(sessionDate) }}</NuxtLink
    >

    <p v-if="loadError" class="alert-error" role="alert">{{ loadError }}</p>
    <p v-else-if="view && !trade" class="alert-error" role="alert">
      Trade introuvable dans cette séance.
    </p>

    <template v-if="trade">
      <header class="analysis-header">
        <h1>
          {{ trade.instrumentSymbol }}
          <span class="badge" :class="trade.direction === 'long' ? 'badge-gain' : 'badge-loss'">
            {{ trade.direction === 'long' ? 'Achat' : 'Vente' }}
          </span>
        </h1>
        <p class="when">
          {{ formatLongDate(sessionDate) }}, {{ toLocalTime(trade.openedAt) }}
          <template v-if="trade.closedAt"> → {{ toLocalTime(trade.closedAt) }}</template>
        </p>
        <p class="result num" :class="resultClass(trade.metrics.rMultiple)">
          {{ trade.exitPrice === null ? 'Ouvert' : formatR(trade.metrics.rMultiple) }}
        </p>
      </header>

      <section class="card" aria-labelledby="signals-title">
        <h2 id="signals-title" class="sr-only">Signaux</h2>
        <p v-if="marketError" class="alert-error" role="alert">{{ marketError }}</p>
        <p v-else-if="!market" class="muted">Chargement du marché…</p>
        <p v-else-if="marketNotice" class="notice">
          {{ marketNotice }}
          <NuxtLink v-if="market.status === 'no_symbol'" to="/settings"
            >Ouvrir les Réglages</NuxtLink
          >
        </p>
        <ul v-else-if="facts?.signals.length" class="signals">
          <li v-for="signal in facts.signals" :key="signal" class="badge badge-loss">
            {{ MARKET_SIGNAL_LABELS[signal] }}
          </li>
        </ul>
        <p v-else class="gain">Rien à signaler sur ce trade.</p>

        <!-- Recréé quand le retour change : ses annotations sont dessinées à la création. -->
        <MarketChart
          v-if="market && market.candles.length"
          :key="review?.updatedAt ?? 'sans-retour'"
          class="chart"
          :candles="market.candles"
          :trade="trade"
          :annotations="review?.annotations ?? []"
        />
      </section>

      <section v-if="review || reviewError" class="card claude" aria-labelledby="claude-title">
        <div class="section-title">
          <h2 id="claude-title">Retour de Claude</h2>
          <span v-if="review" class="hint"
            >Écrit par Claude le
            {{ formatShortDate(new Date(review.updatedAt).toLocaleDateString('en-CA')) }}, à
            {{ toLocalTime(review.updatedAt) }}</span
          >
        </div>
        <p v-if="reviewError" class="alert-error" role="alert">{{ reviewError }}</p>
        <template v-if="review">
          <ul v-if="review.verdicts.length" class="verdicts">
            <li v-for="verdict in review.verdicts" :key="verdict.aspect">
              <span class="badge" :class="RATING_BADGES[verdict.rating]">
                {{ REVIEW_ASPECT_LABELS[verdict.aspect] }} :
                {{ REVIEW_RATING_LABELS[verdict.rating] }}
              </span>
              <span v-if="verdict.comment" class="muted">{{ verdict.comment }}</span>
            </li>
          </ul>
          <p class="summary">{{ review.summary }}</p>
          <div v-if="review.annotations.length">
            <h3 class="annotations-title">Sur le graphique</h3>
            <ul class="annotations">
              <li v-for="(annotation, index) in review.annotations" :key="index">
                {{ describeAnnotation(trade, annotation) }}
              </li>
            </ul>
          </div>
          <div class="claude-actions">
            <ConfirmButton
              label="Supprimer ce retour"
              confirm-label="Confirmer la suppression"
              @confirm="deleteReview"
            />
          </div>
        </template>
      </section>

      <div class="columns">
        <section v-if="beforeSentences.length" class="card">
          <h2>Ce que tu voyais</h2>
          <ul class="sentences">
            <li v-for="sentence in beforeSentences" :key="sentence">{{ sentence }}</li>
          </ul>
        </section>
        <section v-if="afterSentences.length" class="card">
          <h2>La suite</h2>
          <ul class="sentences">
            <li v-for="sentence in afterSentences" :key="sentence">{{ sentence }}</li>
          </ul>
        </section>

        <section class="card">
          <h2>Ta décision</h2>
          <dl class="decision">
            <div>
              <dt>Setup</dt>
              <dd>{{ (trade.setupId && setupsById.get(trade.setupId)?.name) || '—' }}</dd>
            </div>
            <div>
              <dt>Émotion</dt>
              <dd>{{ (trade.emotionId && emotionsById.get(trade.emotionId)?.name) || '—' }}</dd>
            </div>
            <div>
              <dt>Plan respecté</dt>
              <dd>
                {{ trade.followedPlan === null ? '—' : trade.followedPlan ? 'Oui' : 'Non' }}
              </dd>
            </div>
            <div class="wide">
              <dt>Raison d’entrée</dt>
              <dd>{{ trade.entryReason || '—' }}</dd>
            </div>
            <div v-if="view?.day?.scenarios" class="wide">
              <dt>Scénarios du plan</dt>
              <dd>{{ view.day.scenarios }}</dd>
            </div>
            <div v-if="trade.lesson" class="wide">
              <dt>Leçon</dt>
              <dd>{{ trade.lesson }}</dd>
            </div>
          </dl>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.analysis {
  display: grid;
  gap: var(--space-6);
}
.back {
  color: var(--text-muted);
  font-size: var(--text-sm);
  width: max-content;
}
.analysis-header {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2) var(--space-4);
}
.analysis-header h1 {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin: 0;
  font-size: 1.6rem;
}
.when {
  margin: 0;
  color: var(--text-muted);
}
.result {
  margin: 0 0 0 auto;
  font-size: 1.6rem;
  font-weight: 800;
}
.signals {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.notice {
  margin: 0;
  color: var(--text-muted);
}
.notice a {
  margin-left: var(--space-1);
}
.chart {
  margin-top: var(--space-4);
}
.claude {
  display: grid;
  gap: var(--space-4);
}
.claude .section-title {
  margin: 0;
}
.verdicts {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.verdicts li {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--space-2);
}
.summary {
  margin: 0;
  white-space: pre-line;
}
.annotations-title {
  margin: 0 0 var(--space-2);
  font-size: var(--text-sm);
  color: var(--text-muted);
}
.annotations {
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding-left: var(--space-5);
}
.claude-actions {
  display: flex;
  justify-content: flex-end;
}
.columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(22rem, 100%), 1fr));
  gap: var(--space-4);
}
.columns h2 {
  margin: 0 0 var(--space-3);
  font-size: 1rem;
}
.sentences {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding-left: var(--space-5);
}
.decision {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(8rem, 100%), 1fr));
  gap: var(--space-3) var(--space-4);
  margin: 0;
}
.decision .wide {
  grid-column: 1 / -1;
}
.decision dt {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-muted);
}
.decision dd {
  margin: 0;
  white-space: pre-line;
}
</style>
