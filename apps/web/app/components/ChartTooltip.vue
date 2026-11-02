<script setup lang="ts">
/** Bulle d'un graphique : de l'autre côté du point près du bord droit, pour rester dans la carte. */
const props = defineProps<{ x: number; y: number; width: number }>()
const flipped = computed(() => props.x > props.width / 2)
</script>

<template>
  <div
    class="chart-tooltip"
    role="status"
    :style="{
      top: `${y}px`,
      ...(flipped ? { right: `${width - x + 12}px` } : { left: `${x + 12}px` }),
    }"
  >
    <slot />
  </div>
</template>
