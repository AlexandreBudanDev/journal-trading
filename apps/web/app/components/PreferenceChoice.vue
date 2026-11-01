<script setup lang="ts" generic="T extends string | number">
/**
 * Choix exclusif entre quelques options : des boutons radio natifs, pour la navigation aux flèches
 * et l'annonce du groupe. Le contenu d'une option peut être enrichi par l'emplacement `option`.
 */
defineProps<{
  legend: string
  hint?: string
  options: readonly { value: T; label: string; hint?: string }[]
  modelValue: T
}>()
defineEmits<{ 'update:modelValue': [value: T] }>()
const name = useId()
</script>

<template>
  <fieldset class="choice">
    <legend>{{ legend }}</legend>
    <p v-if="hint" class="hint">{{ hint }}</p>
    <div class="options">
      <label
        v-for="option in options"
        :key="option.value"
        class="option"
        :class="{ checked: option.value === modelValue }"
      >
        <input
          type="radio"
          :name="name"
          class="sr-only"
          :checked="option.value === modelValue"
          @change="$emit('update:modelValue', option.value)"
        />
        <slot name="option" :option="option" />
        <span class="option-label">{{ option.label }}</span>
        <span v-if="option.hint" class="hint">{{ option.hint }}</span>
      </label>
    </div>
  </fieldset>
</template>

<style scoped>
.choice {
  min-width: 0;
  margin: 0;
  padding: 0;
  border: 0;
}
legend {
  padding: 0;
  font-weight: 600;
  letter-spacing: normal;
}
.choice > .hint {
  margin: 2px 0 0;
}
.options {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(7.5rem, 100%), 1fr));
  gap: var(--space-2);
  margin-top: var(--space-3);
}
.option {
  position: relative;
  display: grid;
  align-content: center;
  gap: 2px;
  min-height: var(--control);
  padding: var(--space-2) var(--space-3);
  background: var(--surface-well);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  cursor: pointer;
}
.option:hover {
  border-color: var(--control-rim-hover);
}
/* Contour et coche : l'option retenue se repère sans percevoir la couleur. */
.option.checked {
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}
.option.checked .option-label::after {
  content: ' ✓';
  content: ' ✓' / '';
}
.option:has(:focus-visible) {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.option-label {
  font-weight: 600;
}
</style>
