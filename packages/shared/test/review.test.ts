import { describe, expect, it } from 'vitest'
import { tradeReviewInputSchema } from '../src/schemas/review.js'

const base = { summary: 'Lecture correcte.', verdicts: [], annotations: [] }
const ok = (annotations: unknown[]) =>
  tradeReviewInputSchema.safeParse({ ...base, annotations }).success

describe('retour de Claude', () => {
  it('accepte un niveau en prix ou en R, jamais les deux ni aucun', () => {
    expect(ok([{ kind: 'level', price: 3910.5, label: 'Support' }])).toBe(true)
    expect(ok([{ kind: 'level', r: 1.5, label: 'Objectif réaliste' }])).toBe(true)
    expect(ok([{ kind: 'level', price: 3910, r: 1, label: 'x' }])).toBe(false)
    expect(ok([{ kind: 'level', label: 'x' }])).toBe(false)
  })

  it('exige une zone ordonnée, dans une seule unité', () => {
    const zone = {
      kind: 'zone',
      from: '2026-10-30T14:00:00Z',
      to: '2026-10-30T15:00:00Z',
      label: 'Range',
    }
    expect(ok([{ ...zone, low: 1, high: 2 }])).toBe(true)
    expect(ok([{ ...zone, lowR: -0.5, highR: 0.5 }])).toBe(true)
    expect(ok([{ ...zone, low: 2, high: 1 }])).toBe(false)
    expect(ok([{ ...zone, low: 1, highR: 2 }])).toBe(false)
    expect(ok([{ ...zone, to: zone.from, low: 1, high: 2 }])).toBe(false)
  })

  it('borne le nombre d’annotations et refuse deux verdicts sur le même aspect', () => {
    const many = Array.from({ length: 9 }, () => ({ kind: 'level', r: 1, label: 'x' }))
    expect(ok(many)).toBe(false)
    const twice = [
      { aspect: 'entry', rating: 'good' },
      { aspect: 'entry', rating: 'improve' },
    ]
    expect(tradeReviewInputSchema.safeParse({ ...base, verdicts: twice }).success).toBe(false)
  })
})
