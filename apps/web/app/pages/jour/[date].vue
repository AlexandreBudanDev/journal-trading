<script setup lang="ts">
import type { DayView, Trade } from '@tj/shared'
import type { DayField } from '~/components/DayForm.vue'

/** Une séance de trading : plan, trades et bilan sur un seul écran. */
const route = useRoute()
const sessionDate = computed(() => String(route.params.date))

if (!isValidIsoDate(route.params.date)) {
  await navigateTo(`/jour/${todayIso()}`, { replace: true })
}

const { ensureLoaded, instruments, error: referentialsError } = useReferentials()
const view = ref<DayView | null>(null)
const loadError = ref<string | null>(null)

async function load(): Promise<void> {
  loadError.value = null
  try {
    const [day] = await Promise.all([api<DayView>(`/days/${sessionDate.value}`), ensureLoaded()])
    view.value = day
  } catch (error) {
    loadError.value = apiErrorMessage(error, 'Impossible de charger la séance.')
  }
}
watch(sessionDate, load, { immediate: true })

useHead(() => ({ title: `${formatShortDate(sessionDate.value)} · Journal de trading` }))
const isToday = computed(() => sessionDate.value === todayIso())

// Fenêtre de saisie : null = fermée, 'new' = création, sinon le trade modifié.
const editing = ref<Trade | 'new' | null>(null)
const hasActiveInstrument = computed(() => instruments.value.some((i) => i.isActive))

async function onTradeChanged(): Promise<void> {
  editing.value = null
  await load()
}

const planFields: DayField[] = [
  {
    key: 'marketContext',
    label: 'Contexte de marché',
    type: 'textarea',
    placeholder: 'Tendance de fond, gap, sentiment…',
  },
  {
    key: 'keyLevels',
    label: 'Niveaux clés',
    type: 'textarea',
    placeholder: '7505 support · 7565 résistance',
  },
  {
    key: 'economicEvents',
    label: 'Annonces économiques',
    type: 'text',
    placeholder: '14:30 PIB US',
  },
  {
    key: 'scenarios',
    label: 'Scénarios (si… alors…)',
    type: 'textarea',
    span: true,
    placeholder: 'Si cassure de 7515 avec volume → achat, stop sous 7505',
  },
  { key: 'maxDailyLoss', label: 'Perte max du jour (€)', type: 'number' },
  { key: 'maxTrades', label: 'Nombre max de trades', type: 'number' },
  { key: 'energyLevel', label: 'Énergie (1 à 5)', type: 'energy' },
  { key: 'mindset', label: 'État d’esprit', type: 'text', placeholder: 'Reposé, concentré' },
]
const reviewFields: DayField[] = [
  { key: 'reviewWentWell', label: 'Ce qui a bien marché', type: 'textarea' },
  {
    key: 'reviewMainMistake',
    label: 'Erreur principale',
    type: 'textarea',
    hint: 'Une seule, pour qu’elle reste actionnable.',
  },
  { key: 'reviewRuleTomorrow', label: 'Règle pour demain', type: 'textarea' },
]
</script>

<template>
  <section>
    <header class="page-header">
      <div>
        <h1 class="capitalize-first">{{ formatLongDate(sessionDate) }}</h1>
        <span v-if="isToday" class="badge">Aujourd’hui</span>
      </div>
      <nav class="day-nav" aria-label="Changer de jour">
        <NuxtLink
          class="btn btn-ghost btn-sm"
          :to="`/jour/${shiftDate(sessionDate, -1)}`"
          aria-label="Jour précédent"
          >←</NuxtLink
        >
        <NuxtLink v-if="!isToday" class="btn btn-ghost btn-sm" :to="`/jour/${todayIso()}`"
          >Aujourd’hui</NuxtLink
        >
        <NuxtLink
          class="btn btn-ghost btn-sm"
          :to="`/jour/${shiftDate(sessionDate, 1)}`"
          aria-label="Jour suivant"
          >→</NuxtLink
        >
      </nav>
    </header>

    <p v-if="loadError || referentialsError" class="alert-error" role="alert">
      {{ loadError || referentialsError }}
      <button class="btn-link" type="button" @click="load">Réessayer</button>
    </p>

    <div v-if="view" class="stack">
      <SummaryTiles :summary="view.summary" />

      <article class="card">
        <div class="section-title">
          <h2>1. Plan</h2>
          <span class="hint">Avant la séance</span>
        </div>
        <DayForm
          :session-date="sessionDate"
          :view="view"
          :fields="planFields"
          submit-label="Enregistrer le plan"
          @saved="view = $event"
        />
      </article>

      <article class="card">
        <div class="section-title">
          <h2>2. Trades</h2>
          <button
            class="btn btn-primary btn-sm"
            type="button"
            :disabled="!hasActiveInstrument"
            @click="editing = 'new'"
          >
            + Nouveau trade
          </button>
        </div>
        <p v-if="!hasActiveInstrument" class="muted">
          Ajoute d’abord tes actifs (symbole, valeur du point) dans
          <NuxtLink to="/settings">Réglages</NuxtLink>.
        </p>
        <TradesTable v-if="view.trades.length" :trades="view.trades" @select="editing = $event" />
        <p v-else-if="hasActiveInstrument" class="muted">Aucun trade pour cette séance.</p>
      </article>

      <article class="card">
        <div class="section-title">
          <h2>3. Bilan</h2>
          <span class="hint">Après la séance</span>
        </div>
        <DayForm
          :session-date="sessionDate"
          :view="view"
          :fields="reviewFields"
          submit-label="Enregistrer le bilan"
          @saved="view = $event"
        />
      </article>
    </div>
    <p v-else-if="!loadError" class="muted">Chargement…</p>

    <TradeForm
      v-if="editing"
      :key="editing === 'new' ? 'new' : editing.id"
      :session-date="sessionDate"
      :trade="editing === 'new' ? null : editing"
      @saved="onTradeChanged"
      @deleted="onTradeChanged"
      @close="editing = null"
    />
  </section>
</template>

<style scoped>
.day-nav {
  display: flex;
  gap: var(--space-2);
}
.day-nav .btn {
  text-decoration: none;
}
</style>
