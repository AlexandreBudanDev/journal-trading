<script setup lang="ts">
import type { SessionStatus } from '@tj/shared'

/** Horloges de salle de marché : l'heure de chaque place, la session en cours ressort en sable. */
const props = defineProps<{ statuses: readonly SessionStatus[]; now: Date }>()

const clocks = computed(() =>
  props.statuses.map((status) => ({
    ...status,
    time: new Intl.DateTimeFormat('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: status.session.timeZone,
    }).format(props.now),
    next: formatDelay(status.isOpen ? status.closesAt : status.opensAt, props.now),
  })),
)
</script>

<template>
  <ul>
    <li v-for="clock in clocks" :key="clock.session.id" :class="{ open: clock.isOpen }">
      <span class="city">{{ clock.session.city }}</span>
      <time class="time num">{{ clock.time }}</time>
      <span class="next num">{{ clock.isOpen ? 'ferme' : 'ouvre' }} {{ clock.next }}</span>
    </li>
  </ul>
</template>

<style scoped>
ul {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  display: grid;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-well);
  box-shadow: var(--well-shadow);
}
li.open {
  border-color: transparent;
  background: var(--accent-fill);
  box-shadow: var(--drop-edge);
  color: var(--accent-contrast);
}
.city,
.next {
  font-size: 0.875rem;
  font-weight: 600;
}
.time {
  font-size: 1.5rem;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.01em;
}
</style>
