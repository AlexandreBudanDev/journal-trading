<script setup lang="ts">
import type { UserPreferences } from '@tj/shared'

/** Goûts d'affichage. Ce qui relève du confort d'usage est dans la partie Accessibilité. */
const { preferences, update } = usePreferences()

const ACCENT_OPTIONS = [
  { value: 'green', label: 'Vert anglais' },
  { value: 'navy', label: 'Bleu marine' },
  { value: 'burgundy', label: 'Bordeaux' },
  { value: 'bronze', label: 'Bronze' },
] as const satisfies readonly { value: UserPreferences['accent']; label: string }[]

const DENSITY_OPTIONS = [
  { value: 'comfortable', label: 'Confortable' },
  { value: 'compact', label: 'Compacte', hint: 'Plus de lignes à l’écran' },
] as const satisfies readonly { value: UserPreferences['density']; label: string; hint?: string }[]

const SESSIONS_OPTIONS = [
  { value: 'dial', label: 'Cadran' },
  { value: 'clocks', label: 'Horloges' },
  { value: 'summary', label: 'Résumé' },
] as const satisfies readonly { value: UserPreferences['sessionsView']; label: string }[]
</script>

<template>
  <section id="personnalisation" class="card profile-section" aria-labelledby="perso-title">
    <h2 id="perso-title">Personnalisation</h2>
    <PreferenceChoice
      legend="Teinte de l’interface"
      hint="Boutons, liens et fond. Les gains et les pertes gardent leurs couleurs."
      :options="ACCENT_OPTIONS"
      :model-value="preferences.accent"
      @update:model-value="update({ accent: $event })"
    >
      <template #option="{ option }">
        <span class="swatch" :data-accent-swatch="option.value" aria-hidden="true" />
      </template>
    </PreferenceChoice>
    <PreferenceChoice
      legend="Densité de l’affichage"
      :options="DENSITY_OPTIONS"
      :model-value="preferences.density"
      @update:model-value="update({ density: $event })"
    />
    <PreferenceChoice
      legend="Vue des sessions à l’ouverture"
      :options="SESSIONS_OPTIONS"
      :model-value="preferences.sessionsView"
      @update:model-value="update({ sessionsView: $event })"
    />
  </section>
</template>

<style scoped>
.swatch {
  width: 100%;
  height: var(--space-3);
  margin-bottom: var(--space-1);
  border-radius: 999px;
}
[data-accent-swatch='green'] {
  background: var(--swatch-green);
}
[data-accent-swatch='navy'] {
  background: var(--swatch-navy);
}
[data-accent-swatch='burgundy'] {
  background: var(--swatch-burgundy);
}
[data-accent-swatch='bronze'] {
  background: var(--swatch-bronze);
}
</style>
