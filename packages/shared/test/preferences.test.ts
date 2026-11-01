import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PREFERENCES,
  normalizePreferences,
  preferenceAttributes,
  userPreferencesSchema,
} from '../src/schemas/preferences.js'

describe('normalizePreferences', () => {
  it('rend les défauts pour un document vide ou illisible', () => {
    expect(normalizePreferences({})).toEqual(DEFAULT_PREFERENCES)
    expect(normalizePreferences(null)).toEqual(DEFAULT_PREFERENCES)
    expect(normalizePreferences('texte')).toEqual(DEFAULT_PREFERENCES)
  })

  it('garde les valeurs valides et écarte seulement les autres', () => {
    const preferences = normalizePreferences({ textScale: 150, colorVision: 'inconnu', ancien: 1 })
    expect(preferences).toEqual({ ...DEFAULT_PREFERENCES, textScale: 150 })
  })

  it('produit toujours un document accepté par le schéma', () => {
    expect(userPreferencesSchema.safeParse(normalizePreferences({})).success).toBe(true)
  })
})

describe('preferenceAttributes', () => {
  it('ne pose aucun attribut avec les valeurs par défaut', () => {
    expect(preferenceAttributes(DEFAULT_PREFERENCES)).toEqual({})
  })

  it('traduit choix et interrupteurs', () => {
    expect(
      preferenceAttributes({ ...DEFAULT_PREFERENCES, textScale: 200, highContrast: true }),
    ).toEqual({ 'data-text-scale': '200', 'data-high-contrast': '' })
  })

  it('force les symboles avec une palette de daltonisme', () => {
    expect(preferenceAttributes({ ...DEFAULT_PREFERENCES, colorVision: 'deuteranopia' })).toEqual({
      'data-color-vision': 'deuteranopia',
      'data-signals': '',
    })
  })
})
