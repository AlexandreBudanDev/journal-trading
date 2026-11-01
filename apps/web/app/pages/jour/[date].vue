<script setup lang="ts">
import type { DayView, Trade } from '@tj/shared'
import type { DayField } from '~/components/DayForm.vue'

/** Une séance de trading : plan, trades et bilan sur un seul écran. */

// Clé fixe : la page est réutilisée d'un jour à l'autre au lieu d'être recréée. Le calendrier garde
// ainsi son état et le focus clavier ; les données suivent la date via le watch de load().
definePageMeta({ key: 'jour' })

const route = useRoute()
const sessionDate = computed(() => String(route.params.date))

const { ensureLoaded, instruments, error: referentialsError } = useReferentials()
const { invalidate } = useMonthDays()
const view = ref<DayView | null>(null)
const loadError = ref<string | null>(null)

async function load(): Promise<void> {
  // La page étant réutilisée, une date invalide peut arriver par navigation : on la contrôle ici.
  if (!isValidIsoDate(route.params.date)) {
    await navigateTo(`/jour/${todayIso()}`, { replace: true })
    return
  }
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
  await Promise.all([load(), invalidate(sessionDate.value)])
}

/** Plan ou bilan enregistré : la vue est à jour, le calendrier doit refléter la séance. */
function onDaySaved(updated: DayView): void {
  view.value = updated
  void invalidate(sessionDate.value)
}

// Sur mobile, le calendrier se déplie à la demande et se replie après un changement de jour.
const showCalendar = ref(false)
watch(sessionDate, () => (showCalendar.value = false))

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
    span: true,
    placeholder: '14:30 PIB US',
  },
  {
    key: 'scenarios',
    label: 'Scénarios (si… alors…)',
    type: 'textarea',
    span: true,
    placeholder: 'Si cassure de 7515 avec volume → achat, stop sous 7505',
  },
  { key: 'maxDailyLoss', label: 'Perte max du jour (€)', type: 'number', side: true },
  { key: 'maxTrades', label: 'Nombre max de trades', type: 'number', side: true },
  { key: 'energyLevel', label: 'Énergie (1 à 5)', type: 'energy', side: true },
  {
    key: 'mindset',
    label: 'État d’esprit',
    type: 'text',
    side: true,
    placeholder: 'Reposé, concentré',
  },
]

// Plan rempli : replié par défaut pour laisser les trades en haut de page pendant la séance.
// Un plan vide reste ouvert : c'est la première chose à faire avant la séance.
const planFilled = computed(() =>
  planFields.some(({ key }) => {
    const value = view.value?.day?.[key]
    return value != null && value !== ''
  }),
)
const planExpanded = ref(false)
const showPlanForm = computed(() => !planFilled.value || planExpanded.value)
watch(sessionDate, () => (planExpanded.value = false))

function onPlanSaved(updated: DayView): void {
  onDaySaved(updated)
  planExpanded.value = false
}

const reviewFields: DayField[] = [
  {
    key: 'reviewWentWell',
    label: 'Ce qui a bien marché',
    type: 'textarea',
    placeholder: 'Une décision à refaire demain',
  },
  {
    key: 'reviewMainMistake',
    label: 'Erreur principale',
    type: 'textarea',
    placeholder: 'Une seule, pour qu’elle reste actionnable',
  },
  {
    key: 'reviewRuleTomorrow',
    label: 'Règle pour demain',
    type: 'textarea',
    placeholder: 'Une règle simple à appliquer',
  },
]
</script>

<template>
  <div class="day-layout">
    <header class="page-header day-header">
      <div class="day-title">
        <h1 class="capitalize-first">{{ formatLongDate(sessionDate) }}</h1>
        <span v-if="isToday" class="badge">Aujourd’hui</span>
      </div>
      <nav class="day-nav" aria-label="Changer de jour">
        <button
          class="btn btn-ghost btn-sm calendar-toggle"
          type="button"
          :aria-expanded="showCalendar"
          aria-controls="day-calendar"
          @click="showCalendar = !showCalendar"
        >
          Calendrier
        </button>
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

    <aside id="day-calendar" class="day-aside" :class="{ open: showCalendar }">
      <MonthCalendar :selected="sessionDate" />
      <TradingSessions />
    </aside>

    <section class="day-main">
      <p v-if="loadError || referentialsError" class="alert-error" role="alert">
        {{ loadError || referentialsError }}
        <button class="btn-link" type="button" @click="load">Réessayer</button>
      </p>

      <div v-if="view" class="stack">
        <SummaryTiles :summary="view.summary" />

        <article class="card">
          <div class="section-title">
            <h2>1. Plan</h2>
            <button
              v-if="planFilled"
              class="btn btn-ghost btn-sm"
              type="button"
              :aria-expanded="showPlanForm"
              aria-controls="plan-form"
              @click="planExpanded = !planExpanded"
            >
              {{ showPlanForm ? 'Replier' : 'Modifier' }}
            </button>
            <span v-else class="hint">Avant la séance</span>
          </div>
          <PlanSummary v-if="view.day && !showPlanForm" :day="view.day" />
          <!-- v-show : replier ne doit pas effacer une saisie en cours. -->
          <DayForm
            v-show="showPlanForm"
            id="plan-form"
            :session-date="sessionDate"
            :view="view"
            :fields="planFields"
            side-title="Cadre de la séance"
            submit-label="Enregistrer le plan"
            @saved="onPlanSaved"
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
            @saved="onDaySaved"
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
  </div>
</template>

<style scoped>
/* Grand écran : calendrier fixe à gauche, titre et contenu à droite.
   Petit écran : titre, puis calendrier (replié par défaut), puis contenu. */
.day-layout {
  display: grid;
  grid-template-columns: 20rem minmax(0, 1fr);
  grid-template-areas:
    'aside header'
    'aside main';
  grid-template-rows: auto 1fr;
  align-items: start;
  column-gap: var(--space-6);
}
.day-header {
  grid-area: header;
}
.day-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2) var(--space-3);
}
.day-aside {
  grid-area: aside;
  display: grid;
  gap: var(--space-3);
  position: sticky;
  /* Barre flottante + son décalage + le même espace qu'entre les cartes. */
  top: 100px;
  /* Reste fixe et tient dans la fenêtre ; sur un écran très bas, elle défile sur elle-même plutôt que
     de laisser son bas hors d'atteinte. */
  max-height: calc(100dvh - 124px);
  overflow-y: auto;
  overscroll-behavior: contain;
}
.day-main {
  grid-area: main;
  min-width: 0;
}
.calendar-toggle {
  display: none;
}
@container page (max-width: 68.99rem) {
  .day-layout {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas:
      'header'
      'aside'
      'main';
    grid-template-rows: auto;
  }
  .day-aside.open {
    margin-bottom: var(--space-6);
  }
  .day-aside {
    gap: var(--space-4);
    position: static;
    max-height: none;
    overflow-y: visible;
  }
  .day-aside:not(.open) {
    display: none;
  }
  .calendar-toggle {
    display: inline-flex;
  }
}
.day-nav {
  display: flex;
  gap: var(--space-2);
}
.day-nav .btn {
  text-decoration: none;
}
</style>
