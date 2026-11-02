<script setup lang="ts">
import type { SessionStatus } from '@tj/shared'

/** Cadran de 24 heures : un anneau par session, l'aiguille marque l'heure actuelle. */
const props = defineProps<{ statuses: readonly SessionStatus[]; now: Date }>()

const CENTER = 84
const RINGS = [60, 50, 40, 30]
const HOUR_LABELS = [0, 6, 12, 18]

const hovered = ref<string | null>(null)

const hoursOf = (instant: Date): number => instant.getHours() + instant.getMinutes() / 60

/** Point du cadran pour une heure : minuit en haut, sens des aiguilles d'une montre. */
function point(hour: number, radius: number): { x: number; y: number } {
  const angle = (hour / 24) * 2 * Math.PI - Math.PI / 2
  return { x: CENTER + radius * Math.cos(angle), y: CENTER + radius * Math.sin(angle) }
}

function arc(start: number, end: number, radius: number): string {
  const from = point(start, radius)
  const to = point(end, radius)
  const span = (end - start + 24) % 24
  return `M${from.x} ${from.y}A${radius} ${radius} 0 ${span > 12 ? 1 : 0} 1 ${to.x} ${to.y}`
}

const rings = computed(() =>
  props.statuses.map((status, index) => ({
    id: status.session.id,
    isOpen: status.isOpen,
    radius: RINGS[index] ?? 30,
    start: hoursOf(status.opensAt),
    end: hoursOf(status.closesAt),
  })),
)
const ticks = computed(() =>
  Array.from({ length: 24 }, (_, hour) => ({
    hour,
    from: point(hour, hour % 6 === 0 ? 63 : 65),
    to: point(hour, 68),
  })),
)
const needle = computed(() => point(hoursOf(props.now), 67))
const clock = computed(() => toLocalTime(props.now.toISOString()))
const openCities = computed(() =>
  props.statuses.filter((status) => status.isOpen).map((status) => status.session.city),
)
const summary = computed(
  () =>
    `Cadran de 24 heures, il est ${clock.value}. ` +
    (openCities.value.length
      ? `En cours : ${openCities.value.join(', ')}.`
      : 'Aucune session en cours.'),
)

function ringClass(ring: { id: string; isOpen: boolean }): Record<string, boolean> {
  return { open: ring.isOpen, dim: hovered.value !== null && hovered.value !== ring.id }
}
</script>

<template>
  <div class="dial">
    <svg width="168" height="168" viewBox="0 0 168 168" role="img" :aria-label="summary">
      <line
        v-for="tick in ticks"
        :key="tick.hour"
        class="tick"
        :class="{ major: tick.hour % 6 === 0 }"
        :x1="tick.from.x"
        :y1="tick.from.y"
        :x2="tick.to.x"
        :y2="tick.to.y"
      />
      <text
        v-for="hour in HOUR_LABELS"
        :key="hour"
        :x="point(hour, 77).x"
        :y="point(hour, 77).y"
        class="hour"
      >
        {{ hour }}
      </text>
      <g v-for="ring in rings" :key="ring.id">
        <circle class="track" :cx="CENTER" :cy="CENTER" :r="ring.radius" />
        <path class="arc" :class="ringClass(ring)" :d="arc(ring.start, ring.end, ring.radius)" />
      </g>
      <line class="needle" :x1="CENTER" :y1="CENTER" :x2="needle.x" :y2="needle.y" />
      <circle class="hub" :cx="CENTER" :cy="CENTER" r="23" />
      <text class="time num" :x="CENTER" :y="CENTER">{{ clock }}</text>
    </svg>
    <ul>
      <li
        v-for="status in statuses"
        :key="status.session.id"
        :class="{ open: status.isOpen }"
        tabindex="0"
        @mouseenter="hovered = status.session.id"
        @mouseleave="hovered = null"
        @focus="hovered = status.session.id"
        @blur="hovered = null"
      >
        <strong>{{ status.session.city }}</strong>
        <span class="num">
          {{ toLocalTime(status.opensAt.toISOString()) }}–{{
            toLocalTime(status.closesAt.toISOString())
          }}
        </span>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.dial {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--space-2);
}
/* En rem : le cadran grandit avec le texte, et sa légende passe dessous quand la place manque. */
svg {
  display: block;
  flex: none;
  width: var(--dial-size);
  max-width: 100%;
  height: auto;
}
.tick {
  stroke: var(--text);
  stroke-width: 1;
  opacity: 0.35;
}
.tick.major {
  stroke-width: 1.5;
  opacity: 0.8;
}
.hour,
.time {
  fill: var(--text);
  font-size: 13px;
  text-anchor: middle;
  dominant-baseline: central;
}
.hour {
  font-weight: 600;
}
.time {
  font-weight: 800;
}
.track,
.arc {
  fill: none;
  stroke-width: 6;
}
.track {
  stroke: var(--picker-bg);
}
.arc {
  stroke: var(--accent);
  stroke-linecap: round;
  opacity: 0.4;
  transition: opacity 0.15s;
}
.arc.open {
  opacity: 1;
}
.arc.dim {
  opacity: 0.15;
}
.needle {
  stroke: var(--text);
  stroke-width: 2;
  stroke-linecap: round;
}
.hub {
  fill: var(--bg);
  stroke: var(--rim);
}
ul {
  flex: 1 1 5.5rem;
  min-width: 0;
  display: grid;
  gap: var(--space-1);
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: var(--text-sm);
}
li {
  display: grid;
  white-space: nowrap;
  padding-left: var(--space-3);
  position: relative;
  border-radius: var(--radius-sm);
}
li::before {
  content: '';
  position: absolute;
  top: 7px;
  left: 0;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--text-muted);
  opacity: 0.45;
}
li:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
li.open::before {
  background: var(--gain);
  opacity: 1;
}
</style>
