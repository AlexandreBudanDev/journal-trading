<script setup lang="ts">
import type { Trade } from '@tj/shared'

defineProps<{ trades: Trade[] }>()
defineEmits<{ select: [trade: Trade] }>()
const { setupsById, emotionsById } = useReferentials()
</script>

<template>
  <div class="table-wrap">
    <table class="data">
      <thead>
        <tr>
          <th>Heure</th>
          <th>Actif</th>
          <th>Sens</th>
          <th>Setup</th>
          <th class="num">Entrée</th>
          <th class="num">Stop</th>
          <th class="num">Sortie</th>
          <th class="num">Résultat</th>
          <th class="num">€</th>
          <th>Plan</th>
          <th>Émotion</th>
          <th><span class="sr-only">Analyse</span></th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="trade in trades"
          :key="trade.id"
          class="clickable"
          tabindex="0"
          :aria-label="`Modifier le trade ${trade.instrumentSymbol} de ${toLocalTime(trade.openedAt)}`"
          @click="$emit('select', trade)"
          @keydown.enter="$emit('select', trade)"
        >
          <td class="time">{{ toLocalTime(trade.openedAt) }}</td>
          <td>
            <strong>{{ trade.instrumentSymbol }}</strong>
          </td>
          <td>
            <span class="badge" :class="trade.direction === 'long' ? 'badge-gain' : 'badge-loss'">
              {{ trade.direction === 'long' ? 'Achat' : 'Vente' }}
            </span>
          </td>
          <td>{{ (trade.setupId && setupsById.get(trade.setupId)?.name) || '—' }}</td>
          <td class="num">{{ formatNumber(trade.entryPrice) }}</td>
          <td class="num">{{ formatNumber(trade.stopPrice) }}</td>
          <td class="num">
            <template v-if="trade.exitPrice !== null">{{ formatNumber(trade.exitPrice) }}</template>
            <span v-else class="badge badge-warn">Ouvert</span>
          </td>
          <td class="num" :class="resultClass(trade.metrics.rMultiple)">
            {{ formatR(trade.metrics.rMultiple) }}
          </td>
          <td class="num" :class="resultClass(trade.metrics.netPnl)">
            {{ formatMoney(trade.metrics.netPnl) }}
          </td>
          <td>
            <span v-if="trade.followedPlan === null" class="muted">—</span>
            <span v-else :class="trade.followedPlan ? 'gain' : 'loss'">{{
              trade.followedPlan ? 'Oui' : 'Non'
            }}</span>
          </td>
          <td>{{ (trade.emotionId && emotionsById.get(trade.emotionId)?.name) || '—' }}</td>
          <td>
            <!-- .stop : la ligne entière ouvre la modification, ce lien ouvre l'analyse. -->
            <NuxtLink
              :to="`/analyse/${trade.sessionDate}/${trade.id}`"
              class="btn btn-ghost btn-sm"
              :aria-label="`Analyser le trade ${trade.instrumentSymbol} de ${toLocalTime(trade.openedAt)}`"
              @click.stop
              @keydown.enter.stop
            >
              Analyse
            </NuxtLink>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.time {
  font-variant-numeric: tabular-nums;
}
</style>
