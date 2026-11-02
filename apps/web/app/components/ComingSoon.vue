<script setup lang="ts">
defineProps<{ title: string; description: string; iteration: string }>()
</script>

<template>
  <section>
    <h1>{{ title }}</h1>
    <div class="card placeholder">
      <p>{{ description }}</p>
      <p class="tag">{{ iteration }}</p>
    </div>
  </section>
</template>

<style scoped>
h1 {
  margin: 0 0 var(--space-6);
  font-size: 1.5rem;
}
.placeholder {
  color: var(--text-muted);
}
.placeholder p {
  margin: 0;
}
.tag {
  margin-top: var(--space-2) !important;
  font-size: var(--text-sm);
  color: var(--accent);
}
</style>
