import type { Instrument, LabelItem, Referentials } from '@tj/shared'

/**
 * Référentiels de l'utilisateur, chargés une fois et partagés entre les pages.
 * `refresh()` après une modification dans les réglages.
 */
export function useReferentials() {
  const data = useState<Referentials | null>('referentials', () => null)
  const error = useState<string | null>('referentials:error', () => null)

  async function refresh(): Promise<void> {
    try {
      data.value = await api<Referentials>('/referentials')
      error.value = null
    } catch (e) {
      error.value = apiErrorMessage(e, 'Impossible de charger les réglages.')
    }
  }

  async function ensureLoaded(): Promise<void> {
    if (!data.value) await refresh()
  }

  const byId = <T extends { id: string }>(items: T[] | undefined) =>
    new Map((items ?? []).map((item) => [item.id, item]))

  const instruments = computed<Instrument[]>(() => data.value?.instruments ?? [])
  const setups = computed<LabelItem[]>(() => data.value?.setups ?? [])
  const emotions = computed<LabelItem[]>(() => data.value?.emotions ?? [])
  const setupsById = computed(() => byId(data.value?.setups))
  const emotionsById = computed(() => byId(data.value?.emotions))

  return {
    data,
    error,
    refresh,
    ensureLoaded,
    instruments,
    setups,
    emotions,
    setupsById,
    emotionsById,
  }
}
