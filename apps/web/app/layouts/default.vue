<script setup lang="ts">
const { user, logout } = useAuth()

/** Monogramme du compte : l'initiale du nom affiché, à défaut celle de l'e-mail. */
const initial = computed(() =>
  (user.value?.displayName || user.value?.email || '').charAt(0).toUpperCase(),
)

const route = useRoute()
const navigation = computed(() => [
  // « Aujourd'hui » reste actif sur toute page de séance, quel que soit le jour affiché.
  { to: `/jour/${todayIso()}`, label: 'Aujourd’hui', active: route.path.startsWith('/jour/') },
  { to: '/journal', label: 'Journal', active: route.path === '/journal' },
  { to: '/stats', label: 'Statistiques', active: route.path === '/stats' },
  { to: '/settings', label: 'Réglages', active: route.path === '/settings' },
])
</script>

<template>
  <div class="shell">
    <a href="#contenu" class="skip-link">Aller au contenu</a>
    <header class="topbar">
      <NuxtLink to="/" class="brand">Journal<span>.</span></NuxtLink>
      <nav aria-label="Navigation principale">
        <NuxtLink
          v-for="item in navigation"
          :key="item.label"
          :to="item.to"
          class="nav-link"
          :class="{ active: item.active }"
          :aria-current="item.active ? 'page' : undefined"
        >
          {{ item.label }}
        </NuxtLink>
      </nav>
      <div class="account">
        <NuxtLink
          to="/profil"
          class="monogram"
          :class="{ active: route.path === '/profil' }"
          :aria-current="route.path === '/profil' ? 'page' : undefined"
          aria-label="Profil"
          title="Profil"
        >
          <template v-if="initial">{{ initial }}</template>
          <!-- Le temps que le compte se charge : jamais de rond vide. -->
          <svg v-else width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
            <circle cx="9" cy="6" r="3.4" stroke="currentColor" stroke-width="1.6" />
            <path
              d="M2.6 16c.7-3.2 3.2-5 6.4-5s5.7 1.8 6.4 5"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
            />
          </svg>
        </NuxtLink>
        <button type="button" class="btn btn-ghost" @click="logout">Déconnexion</button>
      </div>
    </header>
    <main id="contenu" class="content" tabindex="-1">
      <slot />
    </main>
  </div>
</template>

<style scoped>
.shell {
  min-height: 100dvh;
  display: grid;
  grid-template-rows: auto 1fr;
  /* minmax(0, 1fr) : empêche la nav défilante d'élargir la page sur mobile. */
  grid-template-columns: minmax(0, 1fr);
}
.topbar {
  display: flex;
  align-items: center;
  gap: var(--space-6);
  /* Capsule flottante, centrée : opaque, car le contenu défile dessous. */
  width: min(1120px, 100% - 2 * var(--space-6));
  margin: var(--space-3) auto 0;
  padding: var(--space-2) var(--space-2) var(--space-2) var(--space-5);
  background: var(--bar);
  border: 1px solid var(--border);
  border-radius: var(--radius-in);
  position: sticky;
  top: var(--space-3);
  z-index: 10;
}
.brand {
  font-weight: 800;
  font-size: 1.1rem;
  color: var(--text);
  text-decoration: none;
}
.brand span {
  color: var(--accent);
}
nav {
  display: flex;
  gap: var(--space-1);
  min-width: 0;
  overflow-x: auto;
}
.nav-link {
  display: flex;
  align-items: center;
  height: var(--control-sm);
  padding: 0 var(--space-3);
  border-radius: var(--radius-sm);
  color: var(--text-muted);
  text-decoration: none;
  font-weight: 600;
  white-space: nowrap;
}
.nav-link:hover {
  background: var(--surface-2);
  color: var(--text);
}
.nav-link.active {
  background: var(--accent-fill);
  color: var(--accent-contrast);
}
.account {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.monogram {
  display: grid;
  place-items: center;
  width: var(--control);
  height: var(--control);
  border: 1px solid var(--rim);
  border-radius: 50%;
  background: var(--accent-fill);
  color: var(--accent-contrast);
  font-size: 1rem;
  font-weight: 600;
  text-decoration: none;
  transition: border-color 0.15s;
}
.monogram:hover {
  border-color: var(--accent);
}
.monogram:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.monogram.active {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-ring);
}
.content {
  width: 100%;
  /* Large sur grand écran (calendrier + contenu), avec des marges confortables. */
  max-width: 1600px;
  margin: 0 auto;
  padding: var(--space-6);
  /* Seuils des pages en rem, sur ce conteneur : un grand texte rapproche d'autant la mise en page étroite,
     ce qu'une media query en px ne ferait pas. Aucun position: fixed dedans (voir profil.vue). */
  container: page / inline-size;
}

/* Grand texte : le menu passe à la ligne plutôt que de cacher ses liens, et la barre ne reste plus
   collée en haut, où elle mangerait une bonne part de l'écran. */
:global(
  html:is([data-text-scale='150'], [data-text-scale='175'], [data-text-scale='200']) .topbar
) {
  flex-wrap: wrap;
  gap: var(--space-2);
  position: static;
  width: auto;
  margin: var(--space-2) var(--space-4) 0;
}
:global(
  html:is([data-text-scale='150'], [data-text-scale='175'], [data-text-scale='200']) .topbar nav
) {
  order: 3;
  width: 100%;
  flex-wrap: wrap;
  overflow-x: visible;
}

@media (max-width: 720px) {
  .topbar {
    flex-wrap: wrap;
    gap: var(--space-2);
    width: auto;
    margin: var(--space-2) var(--space-4) 0;
    padding: var(--space-2) var(--space-3);
    top: var(--space-2);
  }
  nav {
    order: 3;
    width: 100%;
    gap: 0;
    justify-content: space-between;
  }
  /* Les quatre liens tiennent sur 390 px, sans défilement caché. */
  .nav-link {
    padding: 0 var(--space-2);
    font-size: var(--text-sm);
  }
  .account .btn {
    height: var(--control-sm);
    padding: 0 var(--space-3);
    font-size: var(--text-sm);
  }
  .monogram {
    width: var(--control-sm);
    height: var(--control-sm);
  }
  .content {
    padding: var(--space-4);
  }
}
</style>
