<script setup lang="ts">
import { TRADING_SESSIONS, busiestHours, hourlyActivity, type SessionStatus } from '@tj/shared'

/** Résumé : ce qui se passe maintenant, puis l'activité de la journée heure par heure. */
const props = defineProps<{ statuses: readonly SessionStatus[]; now: Date }>()

const LEVELS = [0, 38, 62, 84, 100]
const AXIS = [0, 6, 12, 18, 24]

const pad = (hour: number): string => `${String(hour).padStart(2, '0')}:00`

const open = computed(() => props.statuses.filter((status) => status.isOpen))
const headline = computed(() =>
  open.value.length
    ? open.value.map((status) => status.session.city).join(' + ')
    : 'Aucune session',
)
const closing = computed(
  () => open.value.toSorted((a, b) => a.closesAt.getTime() - b.closesAt.getTime())[0],
)
const opening = computed(
  () =>
    props.statuses
      .filter((status) => !status.isOpen)
      .toSorted((a, b) => a.opensAt.getTime() - b.opensAt.getTime())[0],
)

// Clé de jour : l'activité ne change qu'à minuit, inutile de la recalculer à chaque rafraîchissement.
const today = computed(() => props.now.toDateString())
const activity = computed(() => {
  const day = new Date(today.value)
  const instants = Array.from(
    { length: 24 },
    (_, hour) => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, 30),
  )
  return hourlyActivity(TRADING_SESSIONS, instants)
})
const busiest = computed(() => busiestHours(activity.value))
const peak = computed(() =>
  busiest.value ? `${pad(busiest.value.from)} – ${pad(busiest.value.to % 24)}` : null,
)
const currentHour = computed(() => props.now.getHours())

const cellStyle = (count: number): Record<string, string> => ({
  background: `color-mix(in srgb, var(--accent) ${LEVELS[count] ?? 100}%, var(--picker-bg))`,
})
const cellTitle = (hour: number, count: number): string =>
  `${pad(hour)} : ${count} session${count > 1 ? 's' : ''}`
</script>

<template>
  <div class="summary">
    <p class="eyebrow">En ce moment</p>
    <p class="headline">{{ headline }}</p>
    <p class="next num">
      <template v-if="closing">
        {{ open.length > 1 ? closing.session.city + ' ferme' : 'Ferme' }} dans
        {{ formatDelay(closing.closesAt, now) }}
      </template>
      <template v-if="closing && opening"><br /></template>
      <template v-if="opening">
        {{ opening.session.city }} ouvre dans {{ formatDelay(opening.opensAt, now) }}
      </template>
    </p>
    <div
      class="heat"
      role="img"
      :aria-label="peak ? `Activité la plus forte : ${peak}` : 'Aucune activité'"
    >
      <i
        v-for="(count, hour) in activity"
        :key="hour"
        :class="{ current: hour === currentHour }"
        :style="cellStyle(count)"
        :title="cellTitle(hour, count)"
      />
    </div>
    <div class="axis num" aria-hidden="true">
      <span v-for="hour in AXIS" :key="hour">{{ hour }}</span>
    </div>
    <p v-if="peak" class="peak num">
      Plus actif <strong>{{ peak }}</strong>
    </p>
  </div>
</template>

<style scoped>
p {
  margin: 0;
}
.eyebrow,
.next,
.peak {
  font-size: var(--text-sm);
  color: var(--text-muted);
}
.eyebrow {
  font-weight: 600;
}
.headline {
  font-size: 1.25rem;
  font-weight: 800;
  line-height: 1.25;
}
.next {
  margin-top: 2px;
}
.heat {
  display: grid;
  grid-template-columns: repeat(24, minmax(0, 1fr));
  gap: 2px;
  margin-top: var(--space-2);
}
.heat i {
  height: 20px;
  border-radius: 3px;
}
.heat i.current {
  outline: 2px solid var(--text);
  outline-offset: 0;
}
.axis {
  display: flex;
  justify-content: space-between;
  margin-top: var(--space-1);
  font-size: var(--text-sm);
  color: var(--text-muted);
}
.peak {
  margin-top: var(--space-1);
}
.peak strong {
  color: var(--text);
}
</style>
