<script setup lang="ts">
useHead({ title: 'Réglages · Journal de trading' })
const { ensureLoaded, setups, emotions, error } = useReferentials()
await ensureLoaded()
</script>

<template>
  <section>
    <header class="page-header">
      <h1>Réglages</h1>
    </header>
    <p v-if="error" class="alert-error" role="alert">{{ error }}</p>
    <div class="stack">
      <InstrumentsEditor />
      <div class="two-columns">
        <LabelsEditor
          kind="setups"
          title="Setups"
          :items="setups"
          placeholder="Nouveau setup (ex. Gap fill)"
        />
        <LabelsEditor
          kind="emotions"
          title="Émotions"
          :items="emotions"
          placeholder="Nouvelle émotion"
        />
      </div>
      <p class="hint">
        Un élément utilisé par un trade n’est jamais supprimé : le désactiver le retire des
        formulaires sans modifier l’historique.
      </p>
    </div>
  </section>
</template>

<style scoped>
.two-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(20rem, 100%), 1fr));
  gap: var(--space-6);
}
</style>
