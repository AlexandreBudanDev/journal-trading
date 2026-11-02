<script setup lang="ts">
import type { DayView, TradingDayInput } from '@tj/shared'

/**
 * Formulaire d'une partie de la journée (plan ou bilan), décrit par une liste de champs.
 * Enregistrement partiel : seuls les champs de ce formulaire sont envoyés, l'autre partie est préservée.
 */
type FieldKey = keyof TradingDayInput
export interface DayField {
  key: FieldKey
  label: string
  type: 'text' | 'textarea' | 'number' | 'energy'
  span?: boolean
  placeholder?: string
  hint?: string
  /** Rangé dans le panneau latéral du formulaire. */
  side?: boolean
}

const props = defineProps<{
  sessionDate: string
  view: DayView
  fields: DayField[]
  submitLabel: string
  /** Titre du panneau latéral ; sans titre, tous les champs restent dans la colonne principale. */
  sideTitle?: string
}>()
const emit = defineEmits<{ saved: [view: DayView] }>()

const values = reactive<Record<string, string | number | ''>>({})
// Dernières valeurs reçues du serveur : un champ qui en diffère contient une saisie en cours.
const synced: Record<string, string | number | ''> = {}
let syncedDate: string | null = null

function load(): void {
  // La page est réutilisée d'un jour à l'autre : un brouillon ne doit pas suivre sur une autre date.
  const sameDay = syncedDate === props.view.sessionDate
  syncedDate = props.view.sessionDate
  for (const field of props.fields) {
    const current = props.view.day?.[field.key] ?? ''
    // Ajouter un trade ou enregistrer l'autre formulaire rafraîchit la vue : ne pas écraser la saisie.
    if (!sameDay || values[field.key] === synced[field.key]) values[field.key] = current
    synced[field.key] = current
  }
}
watch(() => props.view, load, { immediate: true })

const mainFields = computed(() => props.fields.filter((field) => !field.side))
const sideFields = computed(() => props.fields.filter((field) => field.side))

const pending = ref(false)
const errorMessage = ref<string | null>(null)
const errors = ref<Record<string, string>>({})
const savedAt = ref<Date | null>(null)

async function onSubmit(): Promise<void> {
  pending.value = true
  errorMessage.value = null
  errors.value = {}
  const body: Record<string, unknown> = {}
  for (const field of props.fields) {
    const raw = values[field.key]
    body[field.key] =
      field.type === 'number' || field.type === 'energy'
        ? numberOrNull(raw)
        : textOrNull(String(raw ?? ''))
  }
  try {
    const view = await api<DayView>(`/days/${props.sessionDate}`, { method: 'PUT', body })
    savedAt.value = new Date()
    // Saisie enregistrée : la vue reçue (textes normalisés) doit la remplacer.
    Object.assign(synced, values)
    emit('saved', view)
  } catch (error) {
    errorMessage.value = apiErrorMessage(error, 'Enregistrement impossible.')
    errors.value = fieldErrorsFrom(apiErrorDetails(error))
  } finally {
    pending.value = false
  }
}
</script>

<template>
  <form novalidate @submit.prevent="onSubmit">
    <p v-if="errorMessage" class="alert-error" role="alert">{{ errorMessage }}</p>
    <div class="day-form" :class="{ 'has-side': sideFields.length }">
      <template v-for="(group, side) in [mainFields, sideFields]" :key="side">
        <component
          :is="side ? 'aside' : 'div'"
          v-if="group.length"
          :class="side ? 'side-panel' : 'main-panel'"
        >
          <h3 v-if="side && sideTitle" class="side-title">{{ sideTitle }}</h3>
          <div class="form-grid">
            <FormField
              v-for="field in group"
              :key="field.key"
              v-slot="{ id, invalid }"
              :label="field.label"
              :hint="field.hint"
              :error="errors[field.key]"
              :span="field.span"
            >
              <textarea
                v-if="field.type === 'textarea'"
                :id="id"
                v-model="values[field.key]"
                class="input"
                :placeholder="field.placeholder"
                :aria-invalid="invalid"
              />
              <input
                v-else-if="field.type === 'number'"
                :id="id"
                v-model.number="values[field.key]"
                class="input num"
                type="number"
                min="0"
                step="any"
                inputmode="decimal"
                :placeholder="field.placeholder"
                :aria-invalid="invalid"
              />
              <div
                v-else-if="field.type === 'energy'"
                :id="id"
                class="segmented"
                role="group"
                :aria-label="field.label"
              >
                <button
                  v-for="level in 5"
                  :key="level"
                  type="button"
                  :aria-pressed="values[field.key] === level"
                  @click="values[field.key] = values[field.key] === level ? '' : level"
                >
                  {{ level }}
                </button>
              </div>
              <input
                v-else
                :id="id"
                v-model="values[field.key]"
                class="input"
                :placeholder="field.placeholder"
                :aria-invalid="invalid"
              />
            </FormField>
          </div>
        </component>
      </template>
    </div>
    <div class="form-actions day-actions">
      <span v-if="savedAt && !pending" class="hint" role="status"
        >Enregistré à {{ toLocalTime(savedAt.toISOString()) }}</span
      >
      <button class="btn btn-primary" type="submit" :disabled="pending">
        {{ pending ? 'Enregistrement…' : submitLabel }}
      </button>
    </div>
  </form>
</template>

<style scoped>
/* Colonne d'analyse à gauche, cadre chiffré à droite : le regard va du marché aux limites. */
.day-form {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-6);
}
.day-form.has-side {
  grid-template-columns: minmax(0, 1fr) minmax(min(17.3rem, 100%), var(--plan-side-width));
  align-items: stretch;
}
/* Deux champs d'analyse côte à côte ; le dernier s'étire pour finir au niveau du panneau latéral. */
.has-side .main-panel .form-grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-template-rows: auto auto 1fr;
  height: 100%;
}
.has-side .main-panel :deep(.field:last-child) {
  grid-template-rows: auto 1fr;
}
.has-side .main-panel :deep(.field:last-child textarea) {
  height: 100%;
}
.side-panel {
  padding: var(--space-5);
  background: var(--surface-2);
  border: 1px solid var(--rim);
  border-radius: 16px;
}
.side-panel .form-grid {
  grid-template-columns: repeat(var(--plan-side-columns), minmax(0, 1fr));
  gap: var(--space-4);
}
.side-title {
  margin: 0 0 var(--space-4);
  font-size: var(--text-sm);
  font-weight: 700;
}
.side-panel .segmented {
  display: flex;
  justify-self: stretch;
}
.side-panel .segmented button {
  flex: 1;
  padding: 0;
}
.day-actions {
  justify-content: flex-end;
}
@container page (max-width: 58rem) {
  .day-form.has-side {
    grid-template-columns: minmax(0, 1fr);
  }
  .has-side .main-panel .form-grid {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: none;
  }
}
</style>
