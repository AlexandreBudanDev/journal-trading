<script setup lang="ts">
import { TRADING_SESSIONS, sessionStatus } from '@tj/shared'

/** Sessions de trading, en trois présentations au choix ; le choix reste propre à ce navigateur. */
const REFRESH_MS = 5_000
const STORAGE_KEY = 'tj-sessions-view'

const VIEWS = [
  { id: 'dial', label: 'Cadran' },
  { id: 'clocks', label: 'Horloges' },
  { id: 'summary', label: 'Résumé' },
] as const
type View = (typeof VIEWS)[number]['id']

/** Lue dès l'initialisation (l'app est une SPA) : la vue mémorisée s'affiche sans passer par le cadran. */
function savedView(): View {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return VIEWS.find((candidate) => candidate.id === saved)?.id ?? 'dial'
  } catch {
    // Stockage indisponible (navigation privée) : la vue par défaut convient.
    return 'dial'
  }
}

const view = ref<View>(savedView())
const now = ref(new Date())
let timer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  timer = setInterval(() => (now.value = new Date()), REFRESH_MS)
})
onUnmounted(() => clearInterval(timer))

function choose(next: View): void {
  view.value = next
  try {
    localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // Sans stockage, le choix vaut pour cette visite.
  }
}

const statuses = computed(() =>
  TRADING_SESSIONS.map((session) => sessionStatus(session, now.value)),
)
</script>

<template>
  <section class="sessions card" aria-labelledby="sessions-title">
    <header>
      <h2 id="sessions-title">Sessions</h2>
      <div class="switcher" role="group" aria-label="Présentation des sessions">
        <button
          v-for="option in VIEWS"
          :key="option.id"
          type="button"
          :aria-label="option.label"
          :aria-pressed="view === option.id"
          :title="option.label"
          @click="choose(option.id)"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <template v-if="option.id === 'dial'">
              <circle cx="8" cy="8" r="6.2" stroke="currentColor" stroke-width="1.6" />
              <path
                d="M8 4.6V8l2.4 1.6"
                stroke="currentColor"
                stroke-width="1.6"
                stroke-linecap="round"
              />
            </template>
            <template v-else-if="option.id === 'clocks'">
              <rect x="1.5" y="1.5" width="5.5" height="5.5" rx="1.4" fill="currentColor" />
              <rect x="9" y="1.5" width="5.5" height="5.5" rx="1.4" fill="currentColor" />
              <rect x="1.5" y="9" width="5.5" height="5.5" rx="1.4" fill="currentColor" />
              <rect x="9" y="9" width="5.5" height="5.5" rx="1.4" fill="currentColor" />
            </template>
            <template v-else>
              <rect x="1.5" y="3" width="13" height="2" rx="1" fill="currentColor" />
              <rect x="1.5" y="10" width="2.6" height="3.6" rx="0.8" fill="currentColor" />
              <rect x="5.2" y="8" width="2.6" height="5.6" rx="0.8" fill="currentColor" />
              <rect x="8.9" y="9" width="2.6" height="4.6" rx="0.8" fill="currentColor" />
              <rect x="12.6" y="10.6" width="1.9" height="3" rx="0.8" fill="currentColor" />
            </template>
          </svg>
        </button>
      </div>
    </header>
    <SessionsDial v-if="view === 'dial'" :statuses="statuses" :now="now" />
    <SessionsClocks v-else-if="view === 'clocks'" :statuses="statuses" :now="now" />
    <SessionsSummary v-else :statuses="statuses" :now="now" />
  </section>
</template>

<style scoped>
.sessions {
  padding: var(--space-5);
}
header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: var(--space-3);
}
h2 {
  margin: 0;
  font-size: 1rem;
}
.switcher {
  display: flex;
  gap: 2px;
  padding: 2px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--surface-well);
  box-shadow: var(--well-shadow);
}
.switcher button {
  display: grid;
  place-items: center;
  width: var(--control-sm);
  height: var(--control-sm);
  padding: 0;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--text);
  cursor: pointer;
}
.switcher button:hover {
  background: var(--surface-2);
}
.switcher button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.switcher button[aria-pressed='true'] {
  background: var(--accent-fill);
  color: var(--accent-contrast);
}
/* Desktop : plus compact, pour tenir dans la fenêtre avec le calendrier. */
@media (min-width: 1100px) {
  .sessions {
    padding: var(--space-4);
  }
  header {
    margin-bottom: var(--space-2);
  }
}
</style>
