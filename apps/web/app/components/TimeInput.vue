<script setup lang="ts">
/**
 * Champ d'heure : la saisie au clavier reste celle du navigateur, seul le sélecteur est remplacé,
 * car celui du navigateur ne se stylise pas. Sur écran tactile, la roue native reste la plus pratique.
 */
const props = defineProps<{ id: string; modelValue: string; invalid?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const HOURS = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, '0'))
// Pas de 5 minutes pour une liste courte ; la saisie au clavier reste précise à la minute.
const MINUTES = Array.from({ length: 12 }, (_, step) => String(step * 5).padStart(2, '0'))

const popover = ref<HTMLElement | null>(null)
const hour = computed(() => props.modelValue.slice(0, 2))
const minute = computed(() => props.modelValue.slice(3, 5))

function pickHour(value: string): void {
  emit('update:modelValue', `${value}:${minute.value || '00'}`)
}

function pickMinute(value: string): void {
  emit('update:modelValue', `${hour.value || '00'}:${value}`)
  popover.value?.hidePopover()
}

/** À l'ouverture, amène l'heure en cours dans la zone visible de chaque colonne. */
async function onToggle(event: ToggleEvent): Promise<void> {
  if (event.newState !== 'open') return
  await nextTick()
  for (const selected of popover.value?.querySelectorAll('[aria-pressed="true"]') ?? []) {
    selected.scrollIntoView({ block: 'center' })
  }
}
</script>

<template>
  <div class="time-input">
    <input
      :id="id"
      class="input"
      type="time"
      :value="modelValue"
      :aria-invalid="invalid"
      @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
    <button
      class="toggle"
      type="button"
      :popovertarget="`${id}-picker`"
      aria-label="Choisir l’heure"
    >
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.5" />
        <path
          d="M8 4.5V8l2.5 1.5"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
        />
      </svg>
    </button>
    <div :id="`${id}-picker`" ref="popover" class="picker" popover="auto" @toggle="onToggle">
      <div class="column" role="group" aria-label="Heures">
        <button
          v-for="value in HOURS"
          :key="value"
          type="button"
          :aria-pressed="value === hour"
          @click="pickHour(value)"
        >
          {{ value }}
        </button>
      </div>
      <div class="column" role="group" aria-label="Minutes">
        <button
          v-for="value in MINUTES"
          :key="value"
          type="button"
          :aria-pressed="value === minute"
          @click="pickMinute(value)"
        >
          {{ value }}
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.time-input {
  position: relative;
  anchor-scope: --time-input;
  anchor-name: --time-input;
}
.time-input .input {
  padding-right: var(--space-8);
}
.toggle {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  display: none;
  place-items: center;
  width: var(--space-8);
  padding: 0;
  border: 0;
  border-radius: 0 var(--radius-sm) var(--radius-sm) 0;
  background: transparent;
  color: var(--text);
  opacity: 0.7;
  cursor: pointer;
}
.toggle:hover {
  opacity: 1;
}
.toggle:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
@media (hover: hover) and (pointer: fine) {
  .time-input input::-webkit-calendar-picker-indicator {
    display: none;
  }
  .toggle {
    display: grid;
  }
}
.picker {
  position-anchor: --time-input;
  position-area: block-end span-inline-end;
  position-try-fallbacks: flip-block;
  gap: var(--space-1);
  height: 240px;
  margin: var(--space-1) 0;
  padding: var(--space-1);
  border: 1px solid var(--glass-rim);
  border-radius: var(--radius-sm);
  background: var(--picker-bg);
  box-shadow: var(--glass-shadow);
  color: var(--text);
}
.picker:popover-open {
  display: flex;
}
.column {
  display: grid;
  align-content: start;
  gap: 2px;
  width: 64px;
  overflow-y: auto;
  overscroll-behavior: contain;
}
.column button {
  height: var(--control-sm);
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text);
  font: inherit;
  font-variant-numeric: tabular-nums;
  cursor: pointer;
}
.column button:hover {
  background: var(--surface-2);
}
.column button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.column button[aria-pressed='true'] {
  background: var(--accent-fill);
  color: var(--accent-contrast);
}
</style>
