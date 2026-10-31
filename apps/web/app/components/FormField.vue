<script setup lang="ts">
/** Libellé + champ + erreur, avec les attributs d'accessibilité reliés. */
const props = defineProps<{ label: string; error?: string; hint?: string; span?: boolean }>()
const id = useId()
const errorId = computed(() => (props.error ? `${id}-error` : undefined))
</script>

<template>
  <div class="field" :class="{ 'span-all': span }">
    <label :for="id">{{ label }}</label>
    <slot :id="id" :invalid="Boolean(error)" :described-by="errorId" />
    <span v-if="error" :id="errorId" class="field-error" role="alert">{{ error }}</span>
    <span v-else-if="hint" class="hint">{{ hint }}</span>
  </div>
</template>
