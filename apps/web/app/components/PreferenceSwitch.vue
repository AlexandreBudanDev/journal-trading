<script setup lang="ts">
/** Interrupteur de réglage : une case native, donc clavier et lecteurs d'écran fonctionnent d'office. */
defineProps<{ label: string; hint?: string; modelValue: boolean; disabled?: boolean }>()
defineEmits<{ 'update:modelValue': [value: boolean] }>()
</script>

<template>
  <label class="preference" :class="{ disabled }">
    <span class="text">
      <span class="label">{{ label }}</span>
      <span v-if="hint" class="hint">{{ hint }}</span>
    </span>
    <input
      type="checkbox"
      role="switch"
      class="switch"
      :checked="modelValue"
      :disabled="disabled"
      @change="$emit('update:modelValue', ($event.target as HTMLInputElement).checked)"
    />
  </label>
</template>

<style scoped>
.preference {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  min-height: var(--control);
  padding: var(--space-2) 0;
  cursor: pointer;
}
.preference.disabled {
  cursor: not-allowed;
}
.text {
  display: grid;
  gap: 2px;
  min-width: 0;
}
.label {
  font-weight: 600;
}
.switch {
  flex: none;
  position: relative;
  width: 2.75rem;
  height: 1.6rem;
  margin: 0;
  appearance: none;
  background: var(--surface-well);
  border: 1px solid var(--rim);
  border-radius: 999px;
  cursor: inherit;
  transition:
    background-color 0.15s,
    border-color 0.15s;
}
.switch::after {
  content: '';
  position: absolute;
  top: 50%;
  left: 3px;
  width: 1.1rem;
  height: 1.1rem;
  border-radius: 50%;
  background: var(--text-muted);
  transform: translateY(-50%);
  transition: left 0.15s;
}
.switch:checked {
  background: var(--accent-fill);
  border-color: var(--accent);
}
/* La position du curseur dit l'état : jamais la couleur seule. */
.switch:checked::after {
  left: calc(100% - 1.1rem - 3px);
  background: var(--accent-contrast);
}
.switch:disabled {
  opacity: 0.6;
}
@media (forced-colors: active) {
  .switch::after {
    background: ButtonText;
  }
  .switch:checked::after {
    background: Highlight;
  }
}
</style>
