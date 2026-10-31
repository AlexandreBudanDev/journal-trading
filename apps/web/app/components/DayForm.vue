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
}

const props = defineProps<{
  sessionDate: string
  view: DayView
  fields: DayField[]
  submitLabel: string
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
    <div class="form-grid">
      <FormField
        v-for="field in fields"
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
    <div class="form-actions">
      <button class="btn btn-primary" type="submit" :disabled="pending">
        {{ pending ? 'Enregistrement…' : submitLabel }}
      </button>
      <span v-if="savedAt && !pending" class="hint" role="status"
        >Enregistré à {{ toLocalTime(savedAt.toISOString()) }}</span
      >
    </div>
  </form>
</template>
