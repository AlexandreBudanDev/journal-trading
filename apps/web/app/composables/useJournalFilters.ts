import { journalFiltersSchema, journalQuerySchema } from '@tj/shared'

/** Valeurs des filtres : chaîne vide = non filtré, comme l'option « Tous » d'une liste. */
export interface JournalFilterState {
  period: string
  outcome: string
  instrumentId: string
  setupId: string
  emotionId: string
  direction: string
  plan: string
  limits: string
  notes: string
}

const NO_FILTERS: JournalFilterState = {
  period: 'all',
  outcome: '',
  instrumentId: '',
  setupId: '',
  emotionId: '',
  direction: '',
  plan: '',
  limits: '',
  notes: '',
}

const FILTER_KEYS = [
  'outcome',
  'instrumentId',
  'setupId',
  'emotionId',
  'direction',
  'plan',
  'limits',
  'notes',
] as const

/**
 * Filtres des pages Journal et Statistiques, portés par l'adresse : le retour depuis une séance
 * retrouve la même vue, et une vue se garde en favori.
 */
export function useJournalFilters() {
  const route = useRoute()
  const router = useRouter()
  const path = route.path

  /** Une adresse modifiée à la main ne doit pas casser la page : ce qui est invalide est ignoré. */
  const filters = computed<JournalFilterState>(() => {
    const state = { ...NO_FILTERS }
    if (JOURNAL_PERIODS.some(({ id }) => id === route.query.period)) {
      state.period = String(route.query.period)
    }
    for (const key of FILTER_KEYS) {
      const parsed = journalFiltersSchema.shape[key].safeParse(route.query[key])
      if (parsed.success && parsed.data) state[key] = parsed.data
    }
    return state
  })

  const paging = computed(() => ({
    page: journalQuerySchema.shape.page.catch(1).parse(route.query.page),
    pageSize: journalQuerySchema.shape.pageSize.catch(25).parse(route.query.pageSize),
  }))

  /** Filtres tels que l'API les attend : la période nommée devient des dates du jour. */
  const apiFilters = computed(() => {
    const { period, ...values } = filters.value
    const range = JOURNAL_PERIODS.find(({ id }) => id === period)?.range(todayIso()) ?? {}
    return {
      ...Object.fromEntries(Object.entries(values).filter(([, value]) => value !== '')),
      ...range,
    }
  })

  /** Le changement d'adresse vers une séance déclenche aussi les observateurs, juste avant de quitter la page. */
  const isHere = (): boolean => route.path === path

  /** Adresse sans les valeurs par défaut : elle reste lisible et courte. */
  function queryFor(state: JournalFilterState, page = 1, pageSize: number = paging.value.pageSize) {
    const { period, ...values } = state
    return {
      ...Object.fromEntries(Object.entries(values).filter(([, value]) => value !== '')),
      ...(period !== 'all' && { period }),
      ...(page > 1 && { page: String(page) }),
      ...(pageSize !== 25 && { pageSize: String(pageSize) }),
    }
  }

  // Changer de filtre remplace l'entrée d'historique et repart en page 1.
  function onFilters(state: JournalFilterState): void {
    void router.replace({ query: queryFor(state) })
  }
  function resetFilters(): void {
    void router.replace({ query: queryFor(NO_FILTERS) })
  }

  return { filters, paging, apiFilters, isHere, FILTER_KEYS, onFilters, resetFilters, queryFor }
}
