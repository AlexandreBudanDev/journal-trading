<script setup lang="ts">
/** Compte, sécurité, personnalisation et accessibilité : tout ce qui touche à la personne, pas au journal. */
useHead({ title: 'Profil · Journal de trading' })

const { user } = useAuth()
const { saveState } = usePreferences()

const SECTIONS = [
  { id: 'compte', label: 'Compte' },
  { id: 'securite', label: 'Sécurité' },
  { id: 'personnalisation', label: 'Personnalisation' },
  { id: 'accessibilite', label: 'Accessibilité' },
] as const

const initial = computed(() =>
  (user.value?.displayName || user.value?.email || '').charAt(0).toUpperCase(),
)

const SAVE_MESSAGES = {
  idle: '',
  saving: 'Enregistrement…',
  saved: 'Réglages enregistrés',
  error: 'Enregistrement impossible : réglages gardés sur cet appareil seulement',
} as const

// Le message de la visite précédente ne doit pas réapparaître.
onBeforeUnmount(() => {
  saveState.value = 'idle'
})
</script>

<template>
  <section class="profile">
    <header class="page-header identity">
      <span class="avatar" aria-hidden="true">{{ initial }}</span>
      <div class="who">
        <h1>{{ user?.displayName || 'Profil' }}</h1>
        <p class="muted">{{ user?.email }}</p>
      </div>
    </header>

    <nav class="sections" aria-label="Sections du profil">
      <a v-for="section in SECTIONS" :key="section.id" :href="`#${section.id}`">{{
        section.label
      }}</a>
    </nav>

    <div class="stack">
      <ProfileAccount />
      <ProfileSecurity />
      <ProfilePersonalization />
      <ProfileAccessibility />
    </div>

    <!-- Région toujours présente, car un lecteur d'écran n'annonce que les changements d'une zone déjà là.
         Hors de la page : un position: fixed ne se cale plus sur l'écran dans un conteneur de requête. -->
    <Teleport to="body">
      <p class="save-status" :class="saveState" role="status">{{ SAVE_MESSAGES[saveState] }}</p>
    </Teleport>
  </section>
</template>

<style scoped>
.identity {
  justify-content: flex-start;
  flex-wrap: nowrap;
}
.avatar {
  flex: none;
  display: grid;
  place-items: center;
  width: 3.5rem;
  height: 3.5rem;
  border: 1px solid var(--accent);
  border-radius: 50%;
  background: var(--accent-fill);
  color: var(--accent-contrast);
  font-size: 1.4rem;
  font-weight: 650;
}
.who {
  min-width: 0;
  overflow-wrap: anywhere;
}
.who p {
  margin: 0;
}
.sections {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-6);
}
.sections a {
  display: inline-flex;
  align-items: center;
  min-height: var(--control-sm);
  padding: 0 var(--space-3);
  border: 1px solid var(--rim);
  border-radius: 999px;
  background: var(--surface-solid);
  color: var(--text);
  font-size: 0.9375rem;
  font-weight: 600;
  text-decoration: none;
}
.sections a:hover {
  border-color: var(--control-rim-hover);
}
.save-status {
  position: fixed;
  right: var(--space-4);
  bottom: var(--space-4);
  z-index: 20;
  max-width: calc(100vw - 2 * var(--space-4));
  margin: 0;
  padding: var(--space-2) var(--space-4);
  border: 1px solid var(--rim);
  border-radius: 999px;
  background: var(--surface-solid);
  box-shadow: var(--shadow);
  font-size: 0.9375rem;
  font-weight: 600;
}
.save-status.idle {
  /* Reste dans le DOM sans rien montrer. */
  padding: 0;
  border: 0;
  box-shadow: none;
}
.save-status.error {
  border-color: var(--loss);
  border-radius: var(--radius-sm);
}
:deep(.profile-section) {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-6);
  scroll-margin-top: 96px;
}
:deep(.profile-section h2) {
  margin: 0;
  font-size: 1.25rem;
}
:deep(.profile-section h3) {
  margin: 0;
  font-size: 1.05rem;
}
:deep(.profile-form) {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-4);
}
:deep(.profile-form + .profile-form) {
  padding-top: var(--space-6);
  border-top: 1px solid var(--border);
}
/* Un champ de 1 200 px se lit mal : le contenu garde une largeur de lecture, pas le filet de séparation. */
:deep(.profile-form > *) {
  max-width: 44rem;
}
:deep(.form-row) {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}
</style>
