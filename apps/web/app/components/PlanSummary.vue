<script setup lang="ts">
import type { TradingDay } from '@tj/shared'

/**
 * Résumé du plan replié : ce qu'il faut garder sous les yeux pendant la séance.
 * Les valeurs seulement : le respect des limites est déjà signalé par les tuiles de résumé.
 */
const props = defineProps<{ day: TradingDay }>()

// Par ordre d'utilité pendant la séance : le premier champ renseigné donne la ligne de résumé.
const TEXT_FIELDS = [
  { key: 'scenarios', label: 'Scénarios' },
  { key: 'keyLevels', label: 'Niveaux clés' },
  { key: 'marketContext', label: 'Contexte' },
  { key: 'economicEvents', label: 'Annonces' },
  { key: 'mindset', label: 'État d’esprit' },
] as const

const highlight = computed(() => {
  const field = TEXT_FIELDS.find(({ key }) => props.day[key])
  if (!field) return null
  const text = props.day[field.key] as string
  return { label: field.label, firstLine: text.split('\n')[0], text }
})
</script>

<template>
  <div class="plan-summary">
    <p v-if="highlight" class="highlight" :title="highlight.text">
      <span class="muted">{{ highlight.label }} :</span> {{ highlight.firstLine }}
    </p>
    <div class="values">
      <span v-if="day.maxDailyLoss != null" class="badge num"
        >Perte max {{ formatMoney(day.maxDailyLoss, { signed: false }) }}</span
      >
      <span v-if="day.maxTrades != null" class="badge num">{{ day.maxTrades }} trade(s) max</span>
      <span v-if="day.energyLevel != null" class="badge num">Énergie {{ day.energyLevel }}/5</span>
    </div>
  </div>
</template>

<style scoped>
.plan-summary {
  display: grid;
  gap: var(--space-2);
}
.highlight {
  margin: 0;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.values {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
}
.values:empty {
  display: none;
}
</style>
