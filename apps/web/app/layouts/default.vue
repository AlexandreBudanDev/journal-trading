<script setup lang="ts">
const { user, logout } = useAuth()

/** Monogramme du compte : l'API ne connaît que l'e-mail. */
const initial = computed(() => user.value?.email.charAt(0).toUpperCase() ?? '')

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
          {{ initial }}
        </NuxtLink>
        <button type="button" class="btn btn-ghost" @click="logout">Déconnexion</button>
      </div>
    </header>
    <main class="content">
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
    font-size: 0.875rem;
  }
  .account .btn {
    height: var(--control-sm);
    padding: 0 var(--space-3);
    font-size: 0.875rem;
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
