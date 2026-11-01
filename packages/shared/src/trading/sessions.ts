/**
 * Sessions de trading (forex et CFD), à ne pas confondre avec l'ouverture des Bourses actions. Horaires
 * d'usage en heure locale de chaque place : le fuseau IANA gère les changements d'heure, qui ne tombent
 * pas aux mêmes dates en Europe et aux États-Unis. Une session revient tous les jours, week-end compris :
 * c'est un créneau de la journée, pas une Bourse qui ferme. Les horaires réels d'un CFD dépendent de
 * l'instrument et du courtier.
 */
export interface TradingSession {
  id: string
  city: string
  timeZone: string
  /** Heures locales au format HH:MM. */
  open: string
  close: string
}

export const TRADING_SESSIONS: readonly TradingSession[] = [
  { id: 'tokyo', city: 'Tokyo', timeZone: 'Asia/Tokyo', open: '09:00', close: '18:00' },
  { id: 'london', city: 'Londres', timeZone: 'Europe/London', open: '08:00', close: '17:00' },
  { id: 'paris', city: 'Paris', timeZone: 'Europe/Paris', open: '08:00', close: '17:00' },
  { id: 'new-york', city: 'New York', timeZone: 'America/New_York', open: '08:00', close: '17:00' },
]

export interface SessionStatus {
  session: TradingSession
  isOpen: boolean
  /** Bornes de la séance en cours, ou de la prochaine. */
  opensAt: Date
  closesAt: Date
}

const DAY_MS = 86_400_000

// 1. Conversions entre instant et heure locale ------------------------------------------------------

// Un seul formateur par fuseau : sa création est coûteuse, et l'activité en demande des centaines.
const formatters = new Map<string, Intl.DateTimeFormat>()

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone)
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    })
    formatters.set(timeZone, formatter)
  }
  return formatter
}

function wallClock(instant: Date, timeZone: string) {
  const parts = formatterFor(timeZone).formatToParts(instant)
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((candidate) => candidate.type === type)?.value)
  return {
    year: part('year'),
    month: part('month'),
    day: part('day'),
    hour: part('hour'),
    minute: part('minute'),
    second: part('second'),
  }
}

/** Instant d'une heure locale. Deux passes : le décalage peut changer entre l'estimation et le résultat. */
function zonedInstant(dayUtc: number, time: string, timeZone: string): Date {
  const [hour = 0, minute = 0] = time.split(':').map(Number)
  const target = dayUtc + (hour * 60 + minute) * 60_000
  let instant = target
  for (let pass = 0; pass < 2; pass += 1) {
    const clock = wallClock(new Date(instant), timeZone)
    const shown = Date.UTC(
      clock.year,
      clock.month - 1,
      clock.day,
      clock.hour,
      clock.minute,
      clock.second,
    )
    instant += target - shown
  }
  return new Date(instant)
}

// 2. État d'une session ------------------------------------------------------------------------------

export function sessionStatus(session: TradingSession, now: Date = new Date()): SessionStatus {
  const closesOn = (day: number) => zonedInstant(day, session.close, session.timeZone)
  const clock = wallClock(now, session.timeZone)
  let dayUtc = Date.UTC(clock.year, clock.month - 1, clock.day)

  // Séance du jour, ou celle du lendemain si elle est terminée.
  if (closesOn(dayUtc) <= now) dayUtc += DAY_MS

  const opensAt = zonedInstant(dayUtc, session.open, session.timeZone)
  return { session, isOpen: now >= opensAt, opensAt, closesAt: closesOn(dayUtc) }
}

// 3. Activité de la journée --------------------------------------------------------------------------

/**
 * Nombre de sessions ouvertes à chaque instant donné. L'appelant fournit les instants, à l'heure locale
 * de l'utilisateur : ajouter 24 × 1 h à minuit décalerait les cases les jours de changement d'heure.
 */
export function hourlyActivity(
  sessions: readonly TradingSession[],
  instants: readonly Date[],
): readonly number[] {
  return instants.map(
    (instant) => sessions.filter((session) => sessionStatus(session, instant).isOpen).length,
  )
}

/** Plus longue plage où le plus de sessions se chevauchent ; `to` est exclu. */
export function busiestHours(activity: readonly number[]): { from: number; to: number } | null {
  const peak = Math.max(...activity)
  if (peak <= 0) return null
  let best = { from: 0, to: 0 }
  let start = -1
  for (let hour = 0; hour <= activity.length; hour += 1) {
    if (activity[hour] === peak) {
      if (start < 0) start = hour
    } else if (start >= 0) {
      if (hour - start > best.to - best.from) best = { from: start, to: hour }
      start = -1
    }
  }
  return best
}
