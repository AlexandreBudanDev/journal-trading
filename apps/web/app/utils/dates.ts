/**
 * Dates de séance (AAAA-MM-JJ, sans fuseau) et heures locales du navigateur.
 * Les heures sont saisies en heure locale et envoyées à l'API en ISO UTC.
 */
const pad = (n: number): string => String(n).padStart(2, '0')

/** Date locale du jour au format AAAA-MM-JJ (pas toISOString, qui donnerait la date UTC). */
export function todayIso(): string {
  const now = new Date()
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function shiftDate(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number]
  const date = new Date(y, m - 1, d + days)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function isValidIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  return shiftDate(value, 0) === value // rejette 2026-02-30
}

export function formatLongDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number]
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(y, m - 1, d))
}

export function formatShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number]
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  }).format(new Date(y, m - 1, d))
}

/** Avec l'année : un historique complet couvre plusieurs années, et « lun. 21/09 » ne suffit plus. */
export function formatDateWithYear(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number]
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    year: '2-digit',
  }).format(new Date(y, m - 1, d))
}

/** Combine une date de séance et une heure « HH:MM » locales en instant ISO. */
export function toIsoInstant(isoDate: string, time: string): string {
  return new Date(`${isoDate}T${time}:00`).toISOString()
}

/** Heure locale « HH:MM » d'un instant ISO, pour les champs de type time. */
export function toLocalTime(instant: string | null): string {
  if (!instant) return ''
  const date = new Date(instant)
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

// ---- Calendrier mensuel ----------------------------------------------------------------------------

/** Mois « AAAA-MM » d'une date de séance. */
export const monthOf = (isoDate: string): string => isoDate.slice(0, 7)

export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const date = new Date(y, m - 1 + delta, 1)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
}

/** Premier et dernier jour du mois, au format des dates de séance. */
export function monthBounds(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number) as [number, number]
  const last = new Date(y, m, 0).getDate()
  return { from: `${month}-01`, to: `${month}-${pad(last)}` }
}

export function formatMonthYear(month: string): string {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric' }).format(
    new Date(y, m - 1, 1),
  )
}

export interface CalendarCell {
  date: string
  day: number
  inMonth: boolean
  isWeekend: boolean
}

/**
 * Grille du mois en semaines complètes, lundi en premier (usage français) :
 * 5 ou 6 lignes de 7 jours, en incluant la fin du mois précédent et le début du suivant.
 */
export function monthGrid(month: string): CalendarCell[] {
  const { from, to } = monthBounds(month)
  const [y, m] = month.split('-').map(Number) as [number, number]
  const mondayOffset = (new Date(y, m - 1, 1).getDay() + 6) % 7 // 0 = lundi
  const start = shiftDate(from, -mondayOffset)
  const lastOffset = (6 - ((new Date(y, m - 1, Number(to.slice(8))).getDay() + 6) % 7)) % 7
  const end = shiftDate(to, lastOffset)

  const cells: CalendarCell[] = []
  for (let date = start; date <= end; date = shiftDate(date, 1)) {
    const weekday = (new Date(`${date}T12:00:00`).getDay() + 6) % 7
    cells.push({
      date,
      day: Number(date.slice(8)),
      inMonth: date.startsWith(month),
      isWeekend: weekday >= 5,
    })
  }
  return cells
}

/** Délai lisible avant un instant, à la minute supérieure : « 45 min », « 4 h 05 ». */
export function formatDelay(until: Date, now: Date): string {
  const minutes = Math.max(Math.ceil((until.getTime() - now.getTime()) / 60_000), 1)
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`
}
