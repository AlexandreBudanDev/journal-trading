import type { DayListItem } from '@tj/shared'

/**
 * Séances d'un mois (résumés), mises en cache par mois et partagées entre le calendrier et la page.
 * `invalidate(date)` après une modification pour que le calendrier reflète le nouveau résultat.
 */
export function useMonthDays() {
  const cache = useState<Record<string, DayListItem[]>>('month-days', () => ({}))
  const errors = useState<Record<string, string | null>>('month-days:errors', () => ({}))

  async function load(month: string, { force = false } = {}): Promise<void> {
    if (cache.value[month] && !force) return
    const { from, to } = monthBounds(month)
    try {
      const days = await api<DayListItem[]>('/days', { query: { from, to } })
      cache.value = { ...cache.value, [month]: days }
      errors.value = { ...errors.value, [month]: null }
    } catch (error) {
      errors.value = {
        ...errors.value,
        [month]: apiErrorMessage(error, 'Calendrier indisponible.'),
      }
    }
  }

  const invalidate = (date: string): Promise<void> => load(monthOf(date), { force: true })

  const byDate = (month: string) =>
    new Map((cache.value[month] ?? []).map((day) => [day.sessionDate, day]))

  return { cache, errors, load, invalidate, byDate }
}
