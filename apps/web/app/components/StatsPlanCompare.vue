<script setup lang="ts">
import type { Statistics } from '@tj/shared'

/** La question de discipline : que me coûte de sortir de mon plan ? */
const props = defineProps<{ groups: Statistics['groups']['plan'] }>()

const followed = computed(() => props.groups.find((group) => group.key === 'followed'))
const broken = computed(() => props.groups.find((group) => group.key === 'broken'))
const unknown = computed(() => props.groups.find((group) => group.key === null))

const COLUMNS = computed(() => [
  { id: 'followed', label: 'Plan respecté', group: followed.value },
  { id: 'broken', label: 'Hors plan', group: broken.value },
])

const gap = computed(() => {
  const a = followed.value?.expectancyR
  const b = broken.value?.expectancyR
  return a == null || b == null ? null : a - b
})
</script>

<template>
  <div class="section-title">
    <h2>Plan respecté ou non</h2>
  </div>
  <div class="columns">
    <div v-for="column in COLUMNS" :key="column.id" class="column">
      <h3>{{ column.label }}</h3>
      <template v-if="column.group">
        <p class="value num" :class="resultClass(column.group.expectancyR)">
          {{ formatR(column.group.expectancyR) }}
        </p>
        <p class="hint">par trade en moyenne</p>
        <dl>
          <div>
            <dt>Trades</dt>
            <dd class="num">{{ column.group.closedTrades }}</dd>
          </div>
          <div>
            <dt>Réussite</dt>
            <dd class="num">{{ formatPercent(column.group.winRate) }}</dd>
          </div>
          <div>
            <dt>Total</dt>
            <dd class="num">{{ formatR(column.group.totalR) }}</dd>
          </div>
        </dl>
      </template>
      <p v-else class="muted">Aucun trade</p>
    </div>
  </div>
  <p v-if="gap !== null && gap > 0" class="verdict">
    Sortir du plan te coûte <strong class="num">{{ formatNumber(gap, 2) }} R</strong> par trade.
  </p>
  <p v-else-if="gap !== null" class="verdict">
    Pas de coût visible à sortir du plan sur cette sélection.
  </p>
  <p v-if="unknown" class="hint note">
    {{ unknown.closedTrades }} trade(s) non renseigné(s), non comptés ici.
  </p>
</template>

<style scoped>
.columns {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(11rem, 100%), 1fr));
  gap: var(--space-5);
}
h3 {
  margin: 0 0 var(--space-2);
  font-size: 0.9375rem;
  color: var(--text-muted);
}
p {
  margin: 0;
}
.value {
  font-size: 1.75rem;
  font-weight: 700;
  font-variant-numeric: normal;
}
dl {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-5);
  margin: var(--space-3) 0 0;
}
dt {
  font-size: var(--text-sm);
  color: var(--text-muted);
}
dd {
  margin: 0;
  font-weight: 600;
}
.verdict {
  position: relative;
  z-index: 1;
  margin-top: var(--space-4);
}
.note {
  margin-top: var(--space-2);
}
</style>
