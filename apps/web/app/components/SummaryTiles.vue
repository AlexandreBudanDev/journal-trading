<script setup lang="ts">
import type { DaySummary } from '@tj/shared'

defineProps<{ summary: DaySummary }>()
</script>

<template>
  <div class="tiles" aria-label="Résumé de la séance">
    <div class="tile surface">
      <span class="label">Résultat</span>
      <span class="value num" :class="resultClass(summary.totalR)">{{
        formatR(summary.totalR)
      }}</span>
      <span class="sub num" :class="resultClass(summary.totalPnl)">{{
        formatMoney(summary.totalPnl)
      }}</span>
    </div>
    <div class="tile surface">
      <span class="label">Trades</span>
      <span class="value num">{{ summary.tradeCount }}</span>
      <span class="sub">{{ summary.openCount }} ouvert(s)</span>
    </div>
    <div class="tile surface">
      <span class="label">Réussite</span>
      <span class="value num">{{ formatPercent(summary.winRate) }}</span>
      <span class="sub">sur {{ summary.closedCount }} clôturé(s)</span>
    </div>
    <div class="tile surface">
      <span class="label">Plan respecté</span>
      <span class="value num">{{ formatPercent(summary.followedPlanRate) }}</span>
      <span class="sub">
        <LimitBadge label="Perte max" :ok="summary.dailyLossLimitRespected" />
        <LimitBadge label="Nb trades" :ok="summary.maxTradesRespected" />
      </span>
    </div>
  </div>
</template>

<style scoped>
.tiles {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(10rem, 100%), 1fr));
  gap: var(--space-4);
}
.tile {
  display: grid;
  align-content: start;
  gap: var(--space-1);
  padding: var(--tile-padding);
}
.label {
  font-size: var(--text-sm);
  font-weight: 600;
  color: var(--text-muted);
}
.value {
  font-size: 1.5rem;
  font-weight: 800;
}
.sub {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-1);
  font-size: var(--text-sm);
  font-weight: 550;
  color: var(--text-muted);
}
</style>
