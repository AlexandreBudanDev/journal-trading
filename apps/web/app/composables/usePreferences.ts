import {
  ACCESSIBILITY_KEYS,
  DEFAULT_PREFERENCES,
  normalizePreferences,
  preferenceAttributes,
  type PublicUser,
  type UserPreferences,
} from '@tj/shared'

/** Lu aussi par le script inline de nuxt.config.ts, avant le premier rendu. */
const STORAGE_KEY = 'tj-preferences'
/** Assez court pour ne rien perdre en quittant, assez long pour regrouper une série de clics. */
const SAVE_DELAY_MS = 300
const HIGH_CONTRAST_QUERY = '(prefers-contrast: more)'

export type PreferenceSaveState = 'idle' | 'saving' | 'saved' | 'error'

let saveTimer: ReturnType<typeof setTimeout> | undefined
/** Vrai tant qu'un changement local n'est pas confirmé : le serveur ne doit pas l'écraser entre-temps. */
let dirty = false

function cachedPreferences(): UserPreferences {
  try {
    const cached = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as {
      preferences?: unknown
    } | null
    return normalizePreferences(cached?.preferences)
  } catch {
    // Stockage indisponible (navigation privée) ou illisible : les défauts conviennent.
    return { ...DEFAULT_PREFERENCES }
  }
}

/** Attributs de <html>. Le contraste demandé par le système vaut le réglage : main.css n'a qu'une palette à tenir. */
function documentAttributes(preferences: UserPreferences): Record<string, string> {
  const attributes = preferenceAttributes(preferences)
  if (matchMedia(HIGH_CONTRAST_QUERY).matches) attributes['data-high-contrast'] = ''
  return attributes
}

function paint(previous: UserPreferences, next: UserPreferences): void {
  const root = document.documentElement
  const attributes = documentAttributes(next)
  for (const name of Object.keys(documentAttributes(previous))) root.removeAttribute(name)
  // Le contraste a pu changer entre deux peintures : son attribut n'est alors plus dans `previous`.
  root.removeAttribute('data-high-contrast')
  for (const [name, value] of Object.entries(attributes)) root.setAttribute(name, value)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ attributes, preferences: next }))
  } catch {
    // Sans stockage, les réglages reviennent du serveur à chaque visite.
  }
}

/** Réglages du compte : appliqués à l'instant, enregistrés juste après. */
export function usePreferences() {
  const { user, setUser } = useAuth()
  const preferences = useState<UserPreferences>('preferences', cachedPreferences)
  const saveState = useState<PreferenceSaveState>('preferences:save', () => 'idle')

  function apply(next: UserPreferences): void {
    paint(preferences.value, next)
    preferences.value = next
  }

  async function persist(): Promise<void> {
    const sent = preferences.value
    try {
      const response = await api<{ user: PublicUser }>('/profile/preferences', {
        method: 'PUT',
        body: sent,
      })
      // Un clic arrivé pendant l'envoi a sa propre sauvegarde en attente.
      if (preferences.value !== sent) return
      dirty = false
      saveState.value = 'saved'
      setUser(response.user)
    } catch {
      saveState.value = 'error'
    }
  }

  function update(changes: Partial<UserPreferences>): void {
    apply({ ...preferences.value, ...changes })
    if (!user.value) return
    dirty = true
    saveState.value = 'saving'
    clearTimeout(saveTimer)
    saveTimer = setTimeout(() => void persist(), SAVE_DELAY_MS)
  }

  function resetAccessibility(): void {
    const defaults: Record<string, unknown> = {}
    for (const key of ACCESSIBILITY_KEYS) defaults[key] = DEFAULT_PREFERENCES[key]
    update(defaults as Partial<UserPreferences>)
  }

  return { preferences: readonly(preferences), saveState, update, apply, resetAccessibility }
}

/** À poser une fois à la racine : adopte les réglages du compte et suit le contraste du système. */
export function usePreferenceSync(): void {
  const { user } = useAuth()
  const { preferences, apply } = usePreferences()
  const systemContrast = useMediaQuery(HIGH_CONTRAST_QUERY)

  // Un autre appareil a pu les changer : le serveur fait foi, sauf changement local en cours.
  watch(
    () => user.value?.preferences,
    (server) => {
      if (server && !dirty) apply(normalizePreferences(server))
    },
    { immediate: true },
  )
  watch(systemContrast, () => apply({ ...preferences.value }))
}
