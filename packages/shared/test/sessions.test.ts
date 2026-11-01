import { describe, expect, it } from 'vitest'
import {
  TRADING_SESSIONS,
  busiestHours,
  hourlyActivity,
  sessionStatus,
  type TradingSession,
} from '../src/trading/sessions.js'

const session = (id: string): TradingSession => {
  const found = TRADING_SESSIONS.find((candidate) => candidate.id === id)
  if (!found) throw new Error(`Session inconnue : ${id}`)
  return found
}
const status = (id: string, instant: string) => sessionStatus(session(id), new Date(instant))
const opensAt = (id: string, instant: string) => status(id, instant).opensAt.toISOString()

describe('sessionStatus', () => {
  it('suit les changements d’heure de chaque place', () => {
    expect(opensAt('new-york', '2026-01-15T06:00:00Z')).toBe('2026-01-15T13:00:00.000Z')
    expect(opensAt('new-york', '2026-07-15T06:00:00Z')).toBe('2026-07-15T12:00:00.000Z')
    expect(opensAt('london', '2026-01-15T06:00:00Z')).toBe('2026-01-15T08:00:00.000Z')
    expect(opensAt('london', '2026-07-15T06:00:00Z')).toBe('2026-07-15T07:00:00.000Z')
    expect(opensAt('paris', '2026-01-15T06:00:00Z')).toBe('2026-01-15T07:00:00.000Z')
  })

  it('garde Tokyo fixe : le Japon ne change pas d’heure', () => {
    expect(status('tokyo', '2026-01-14T23:00:00Z').closesAt.toISOString()).toBe(
      '2026-01-15T09:00:00.000Z',
    )
    expect(status('tokyo', '2026-07-14T23:00:00Z').closesAt.toISOString()).toBe(
      '2026-07-15T09:00:00.000Z',
    )
  })

  it('gère les semaines où les États-Unis ont changé d’heure avant l’Europe', () => {
    // Le 10 mars 2026, New York est passé à l'heure d'été, pas Londres.
    expect(opensAt('new-york', '2026-03-10T06:00:00Z')).toBe('2026-03-10T12:00:00.000Z')
    expect(opensAt('london', '2026-03-10T06:00:00Z')).toBe('2026-03-10T08:00:00.000Z')
  })

  it('est ouverte à l’ouverture et fermée à la clôture', () => {
    expect(status('london', '2026-07-15T06:59:59Z').isOpen).toBe(false)
    expect(status('london', '2026-07-15T07:00:00Z').isOpen).toBe(true)
    expect(status('london', '2026-07-15T15:59:59Z').isOpen).toBe(true)
    expect(status('london', '2026-07-15T16:00:00Z').isOpen).toBe(false)
  })

  it('renvoie à la séance du lendemain après la clôture', () => {
    const result = status('new-york', '2026-07-15T22:00:00Z')
    expect(result.isOpen).toBe(false)
    expect(result.opensAt.toISOString()).toBe('2026-07-16T12:00:00.000Z')
  })

  it('revient tous les jours, week-end compris', () => {
    // Samedi 31 octobre 2026, 23:10 à Paris : Tokyo ouvre à 01:00, dans moins de 2 h.
    const tokyo = status('tokyo', '2026-10-31T22:10:00Z')
    expect(tokyo.isOpen).toBe(false)
    expect(tokyo.opensAt.toISOString()).toBe('2026-11-01T00:00:00.000Z')

    // Samedi à 11:00 à New York : la session est en cours.
    expect(status('new-york', '2026-07-18T15:00:00Z').isOpen).toBe(true)
    // Vendredi soir à New York : prochaine séance le samedi matin.
    expect(status('new-york', '2026-07-17T22:00:00Z').opensAt.toISOString()).toBe(
      '2026-07-18T12:00:00.000Z',
    )
  })

  it('raisonne sur le jour local de la place, pas sur celui de l’utilisateur', () => {
    // Dimanche 23:30 UTC : déjà lundi 08:30 à Tokyo, ouverture le jour même.
    const result = status('tokyo', '2026-07-19T23:30:00Z')
    expect(result.isOpen).toBe(false)
    expect(result.opensAt.toISOString()).toBe('2026-07-20T00:00:00.000Z')
  })
})

describe('activité de la journée', () => {
  const instants = Array.from(
    { length: 24 },
    (_, hour) => new Date(Date.UTC(2026, 6, 15, hour, 30)),
  )
  const activity = hourlyActivity(TRADING_SESSIONS, instants)

  it('compte les sessions ouvertes heure par heure', () => {
    expect(activity).toHaveLength(24)
    expect(activity[0]).toBe(1) // Tokyo
    expect(activity[8]).toBe(3) // Tokyo, Paris, Londres
    expect(activity[13]).toBe(3) // Paris, Londres, New York
    expect(activity[22]).toBe(0)
  })

  it('retient la plus longue plage de chevauchement', () => {
    expect(busiestHours([0, 2, 2, 1, 2, 2, 2, 0])).toEqual({ from: 4, to: 7 })
    expect(busiestHours(activity)).toEqual({ from: 12, to: 15 })
  })

  it('renvoie un résultat par instant fourni, y compris un jour de 23 heures', () => {
    expect(hourlyActivity(TRADING_SESSIONS, instants.slice(0, 23))).toHaveLength(23)
  })

  it('n’invente pas de pic quand tout est fermé, et gère une plage en fin de journée', () => {
    expect(busiestHours([0, 0, 0])).toBeNull()
    expect(busiestHours([0, 1, 1])).toEqual({ from: 1, to: 3 })
  })
})
