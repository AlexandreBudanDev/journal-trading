import type { JournalFilters } from '@tj/shared'

type Range = Pick<JournalFilters, 'from' | 'to'>

/** Périodes proposées par la page Journal, recalculées à chaque visite : l'URL garde « 90 jours », pas des dates. */
export const JOURNAL_PERIODS: readonly {
  id: string
  label: string
  range: (today: string) => Range
}[] = [
  { id: 'all', label: 'Tout l’historique', range: () => ({}) },
  {
    id: '7d',
    label: '7 derniers jours',
    range: (today) => ({ from: shiftDate(today, -6), to: today }),
  },
  {
    id: '30d',
    label: '30 derniers jours',
    range: (today) => ({ from: shiftDate(today, -29), to: today }),
  },
  {
    id: '90d',
    label: '90 derniers jours',
    range: (today) => ({ from: shiftDate(today, -89), to: today }),
  },
  { id: 'month', label: 'Ce mois-ci', range: (today) => monthBounds(monthOf(today)) },
  {
    id: 'last-month',
    label: 'Mois dernier',
    range: (today) => monthBounds(shiftMonth(monthOf(today), -1)),
  },
  {
    id: 'year',
    label: 'Cette année',
    range: (today) => ({ from: `${today.slice(0, 4)}-01-01`, to: today }),
  },
  {
    id: 'last-year',
    label: 'Année dernière',
    range: (today) => {
      const year = Number(today.slice(0, 4)) - 1
      return { from: `${year}-01-01`, to: `${year}-12-31` }
    },
  },
]
