<script setup lang="ts">
/** Respect d'une limite du plan : rien si la limite n'a pas été fixée. */
defineProps<{ label: string; ok: boolean | null }>()
</script>

<template>
  <span v-if="ok !== null" class="badge" :class="ok ? 'badge-gain' : 'badge-loss'">
    {{ label }} {{ ok ? '✓' : '✗' }}
  </span>
</template>
