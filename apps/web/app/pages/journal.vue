<script setup lang="ts">
import type { DayListItem } from '@tj/shared'

/** Historique des séances : 90 derniers jours, la plus récente en premier. */
useHead({ title: 'Journal · Journal de trading' })

const days = ref<DayListItem[] | null>(null)
const error = ref<string | null>(null)

try {
  days.value = await api<DayListItem[]>('/days')
} catch (e) {
  error.value = apiErrorMessage(e, 'Impossible de charger le journal.')
}

const totals = computed(() => {
  const list = days.value ?? []
  return {
    totalR: list.reduce((sum, d) => sum + d.summary.totalR, 0),
    totalPnl: list.reduce((sum, d) => sum + d.summary.totalPnl, 0),
    trades: list.reduce((sum, d) => sum + d.summary.tradeCount, 0),
  }
})
</script>

<template>
  <section>
    <header class="page-header">
      <h1>Journal</h1>
      <span class="hint">90 derniers jours</span>
    </header>
    <p v-if="error" class="alert-error" role="alert">{{ error }}</p>

    <article v-if="days" class="card">
      <div v-if="days.length" class="table-wrap">
        <table class="data">
          <thead>
            <tr>
              <th>Séance</th>
              <th class="num">Trades</th>
              <th class="num">Résultat</th>
              <th class="num">€</th>
              <th class="num">Plan respecté</th>
              <th>Limites</th>
              <th>Notes</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="day in days"
              :key="day.sessionDate"
              class="clickable"
              tabindex="0"
              @click="navigateTo(`/jour/${day.sessionDate}`)"
              @keydown.enter="navigateTo(`/jour/${day.sessionDate}`)"
            >
              <td>
                <NuxtLink
                  :to="`/jour/${day.sessionDate}`"
                  class="day-link capitalize-first"
                  @click.stop
                  >{{ formatShortDate(day.sessionDate) }}</NuxtLink
                >
              </td>
              <td class="num">{{ day.summary.tradeCount }}</td>
              <td class="num" :class="resultClass(day.summary.totalR)">
                {{ formatR(day.summary.totalR) }}
              </td>
              <td class="num" :class="resultClass(day.summary.totalPnl)">
                {{ formatMoney(day.summary.totalPnl) }}
              </td>
              <td class="num">{{ formatPercent(day.summary.followedPlanRate) }}</td>
              <td>
                <LimitBadge label="Perte" :ok="day.summary.dailyLossLimitRespected" />
                <LimitBadge label="Nb" :ok="day.summary.maxTradesRespected" />
              </td>
              <td>
                <span v-if="day.hasPlan" class="badge">Plan</span>
                <span v-if="day.hasReview" class="badge">Bilan</span>
              </td>
            </tr>
          </tbody>
          <tfoot>
            <tr>
              <th>Total</th>
              <th class="num">{{ totals.trades }}</th>
              <th class="num" :class="resultClass(totals.totalR)">{{ formatR(totals.totalR) }}</th>
              <th class="num" :class="resultClass(totals.totalPnl)">
                {{ formatMoney(totals.totalPnl) }}
              </th>
              <th colspan="3" />
            </tr>
          </tfoot>
        </table>
      </div>
      <p v-else class="muted">
        Aucune séance sur cette période. Commence par
        <NuxtLink :to="`/jour/${todayIso()}`">la séance du jour</NuxtLink>.
      </p>
    </article>
  </section>
</template>

<style scoped>
.day-link {
  color: var(--text);
  text-decoration: none;
  font-weight: 600;
}
td .badge + .badge {
  margin-left: var(--space-1);
}
</style>
