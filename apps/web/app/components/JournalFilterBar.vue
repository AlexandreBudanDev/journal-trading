<script setup lang="ts">
import {
  JOURNAL_LIMIT_STATES,
  JOURNAL_NOTES,
  JOURNAL_OUTCOMES,
  JOURNAL_PLAN_STATES,
  TRADE_DIRECTIONS,
} from '@tj/shared'

/** Valeurs des filtres : chaîne vide = non filtré, comme l'option « Tous » d'une liste. */
export interface JournalFilterState {
  period: string
  outcome: string
  instrumentId: string
  setupId: string
  emotionId: string
  direction: string
  plan: string
  limits: string
  notes: string
}

const props = defineProps<{ modelValue: JournalFilterState }>()
const emit = defineEmits<{ 'update:modelValue': [value: JournalFilterState]; reset: [] }>()

const { instruments, setups, emotions, ensureLoaded } = useReferentials()
onMounted(ensureLoaded)

const OUTCOME_LABELS: Record<(typeof JOURNAL_OUTCOMES)[number], string> = {
  win: 'Séances gagnantes',
  loss: 'Séances perdantes',
  flat: 'Séances à zéro',
  untraded: 'Sans trade clôturé',
}
const DIRECTION_LABELS: Record<(typeof TRADE_DIRECTIONS)[number], string> = {
  long: 'Achat',
  short: 'Vente',
}
const PLAN_LABELS: Record<(typeof JOURNAL_PLAN_STATES)[number], string> = {
  followed: 'Plan respecté',
  broken: 'Plan non respecté',
}
const LIMIT_LABELS: Record<(typeof JOURNAL_LIMIT_STATES)[number], string> = {
  breached: 'Limite dépassée',
  respected: 'Limites respectées',
}
const NOTE_LABELS: Record<(typeof JOURNAL_NOTES)[number], string> = {
  plan: 'Avec un plan',
  review: 'Avec un bilan',
  no_review: 'Bilan manquant',
}

/** Toujours dépliés quand l'un est actif : un filtre invisible fausserait la lecture des résultats. */
const SECONDARY = [
  'instrumentId',
  'setupId',
  'emotionId',
  'direction',
  'plan',
  'limits',
  'notes',
] as const
const secondaryCount = computed(() => SECONDARY.filter((key) => props.modelValue[key]).length)
const expanded = ref(secondaryCount.value > 0)
const active = computed(
  () =>
    secondaryCount.value > 0 ||
    props.modelValue.outcome !== '' ||
    props.modelValue.period !== 'all',
)

function set(key: keyof JournalFilterState, event: Event): void {
  emit('update:modelValue', {
    ...props.modelValue,
    [key]: (event.target as HTMLSelectElement).value,
  })
}

const labelled = (item: { isActive: boolean }, name: string): string =>
  item.isActive ? name : `${name} (désactivé)`
</script>

<template>
  <form class="filters card" role="search" aria-label="Filtres du journal" @submit.prevent>
    <div class="grid">
      <FormField v-slot="{ id }" label="Période">
        <select :id="id" class="input" :value="modelValue.period" @change="set('period', $event)">
          <option v-for="period in JOURNAL_PERIODS" :key="period.id" :value="period.id">
            {{ period.label }}
          </option>
        </select>
      </FormField>
      <FormField v-slot="{ id }" label="Résultat">
        <select :id="id" class="input" :value="modelValue.outcome" @change="set('outcome', $event)">
          <option value="">Tous</option>
          <option v-for="value in JOURNAL_OUTCOMES" :key="value" :value="value">
            {{ OUTCOME_LABELS[value] }}
          </option>
        </select>
      </FormField>
      <div class="actions">
        <button
          type="button"
          class="btn btn-ghost"
          :aria-expanded="expanded"
          aria-controls="journal-more-filters"
          @click="expanded = !expanded"
        >
          {{ expanded ? 'Moins de filtres' : 'Plus de filtres' }}
          <span v-if="secondaryCount" class="badge">{{ secondaryCount }}</span>
        </button>
        <button v-if="active" type="button" class="btn btn-ghost" @click="emit('reset')">
          Réinitialiser
        </button>
      </div>
    </div>

    <div v-show="expanded" id="journal-more-filters" class="grid more">
      <FormField v-slot="{ id }" label="Actif">
        <select
          :id="id"
          class="input"
          :value="modelValue.instrumentId"
          @change="set('instrumentId', $event)"
        >
          <option value="">Tous</option>
          <option v-for="item in instruments" :key="item.id" :value="item.id">
            {{ labelled(item, item.symbol) }}
          </option>
        </select>
      </FormField>
      <FormField v-slot="{ id }" label="Setup">
        <select :id="id" class="input" :value="modelValue.setupId" @change="set('setupId', $event)">
          <option value="">Tous</option>
          <option v-for="item in setups" :key="item.id" :value="item.id">
            {{ labelled(item, item.name) }}
          </option>
        </select>
      </FormField>
      <FormField v-slot="{ id }" label="Émotion">
        <select
          :id="id"
          class="input"
          :value="modelValue.emotionId"
          @change="set('emotionId', $event)"
        >
          <option value="">Toutes</option>
          <option v-for="item in emotions" :key="item.id" :value="item.id">
            {{ labelled(item, item.name) }}
          </option>
        </select>
      </FormField>
      <FormField v-slot="{ id }" label="Sens">
        <select
          :id="id"
          class="input"
          :value="modelValue.direction"
          @change="set('direction', $event)"
        >
          <option value="">Tous</option>
          <option v-for="value in TRADE_DIRECTIONS" :key="value" :value="value">
            {{ DIRECTION_LABELS[value] }}
          </option>
        </select>
      </FormField>
      <FormField v-slot="{ id }" label="Plan du trade">
        <select :id="id" class="input" :value="modelValue.plan" @change="set('plan', $event)">
          <option value="">Tous</option>
          <option v-for="value in JOURNAL_PLAN_STATES" :key="value" :value="value">
            {{ PLAN_LABELS[value] }}
          </option>
        </select>
      </FormField>
      <FormField v-slot="{ id }" label="Limites de la séance">
        <select :id="id" class="input" :value="modelValue.limits" @change="set('limits', $event)">
          <option value="">Toutes</option>
          <option v-for="value in JOURNAL_LIMIT_STATES" :key="value" :value="value">
            {{ LIMIT_LABELS[value] }}
          </option>
        </select>
      </FormField>
      <FormField v-slot="{ id }" label="Notes">
        <select :id="id" class="input" :value="modelValue.notes" @change="set('notes', $event)">
          <option value="">Toutes</option>
          <option v-for="value in JOURNAL_NOTES" :key="value" :value="value">
            {{ NOTE_LABELS[value] }}
          </option>
        </select>
      </FormField>
    </div>
  </form>
</template>

<style scoped>
.grid {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(13rem, 100%), 1fr));
  gap: var(--space-4);
  align-items: end;
}
.more {
  margin-top: var(--space-4);
  padding-top: var(--space-4);
  border-top: 1px solid var(--border);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
</style>
