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
