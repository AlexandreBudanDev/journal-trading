import { z } from 'zod'

/** Paliers de taille du texte, en % : 200 % est l'exigence du critère WCAG 1.4.4. */
export const TEXT_SCALES = [75, 80, 90, 100, 115, 130, 150, 175, 200] as const
export const COLOR_VISIONS = [
  'standard',
  'protanopia',
  'deuteranopia',
  'tritanopia',
  'achromatopsia',
] as const
export const READING_FONTS = ['default', 'legible', 'dyslexic'] as const
export const ACCENTS = ['green', 'navy', 'burgundy', 'bronze'] as const
export const BACKGROUNDS = ['animated', 'still', 'none'] as const
export const DENSITIES = ['comfortable', 'compact'] as const
export const SESSIONS_VIEWS = ['dial', 'clocks', 'summary'] as const

/**
 * Réglages d'un compte, enregistrés d'un bloc. Pas de `.default()` ici : les valeurs par défaut vivent
 * dans DEFAULT_PREFERENCES, seule source appliquée par normalizePreferences.
 */
export const userPreferencesSchema = z.object({
  textScale: z.literal(TEXT_SCALES),
  readingFont: z.enum(READING_FONTS),
  wideSpacing: z.boolean(),
  boldText: z.boolean(),
  underlineLinks: z.boolean(),
  highContrast: z.boolean(),
  colorVision: z.enum(COLOR_VISIONS),
  signalSymbols: z.boolean(),
  solidSurfaces: z.boolean(),
  reduceMotion: z.boolean(),
  strongFocus: z.boolean(),
  largeTargets: z.boolean(),
  accent: z.enum(ACCENTS),
  background: z.enum(BACKGROUNDS),
  surfaceEffects: z.boolean(),
  density: z.enum(DENSITIES),
  sessionsView: z.enum(SESSIONS_VIEWS),
})
export type UserPreferences = z.infer<typeof userPreferencesSchema>

export const DEFAULT_PREFERENCES: UserPreferences = {
  textScale: 100,
  readingFont: 'default',
  wideSpacing: false,
  boldText: false,
  underlineLinks: false,
  highContrast: false,
  colorVision: 'standard',
  signalSymbols: false,
  solidSurfaces: false,
  reduceMotion: false,
  strongFocus: false,
  largeTargets: false,
  accent: 'green',
  background: 'animated',
  surfaceEffects: true,
  density: 'comfortable',
  sessionsView: 'dial',
}

/** Réglages remis à zéro par « Réinitialiser l'accessibilité » : le thème choisi n'en fait pas partie. */
export const ACCESSIBILITY_KEYS = [
  'textScale',
  'readingFont',
  'wideSpacing',
  'boldText',
  'underlineLinks',
  'highContrast',
  'colorVision',
  'signalSymbols',
  'solidSurfaces',
  'reduceMotion',
  'strongFocus',
  'largeTargets',
  'background',
  'surfaceEffects',
] as const satisfies readonly (keyof UserPreferences)[]

/**
 * Relit un document stocké, clé par clé : une valeur inconnue (réglage retiré, version plus ancienne)
 * retombe sur son défaut sans faire perdre les autres. Sert aux documents venus de la base et du navigateur.
 */
export function normalizePreferences(stored: unknown): UserPreferences {
  const source: Record<string, unknown> =
    typeof stored === 'object' && stored !== null ? (stored as Record<string, unknown>) : {}
  const normalized: Record<string, unknown> = { ...DEFAULT_PREFERENCES }
  for (const [key, schema] of Object.entries(userPreferencesSchema.shape)) {
    const parsed = schema.safeParse(source[key])
    if (parsed.success) normalized[key] = parsed.data
  }
  return normalized as UserPreferences
}

/**
 * Traduit les réglages en attributs de <html>, que main.css exploite. Les valeurs par défaut ne posent
 * aucun attribut : sans réglage, la page reste exactement celle de la feuille de style.
 * Les symboles restent forcés avec une palette de daltonisme : la couleur seule n'y suffit justement pas.
 */
export function preferenceAttributes(preferences: UserPreferences): Record<string, string> {
  const attributes: Record<string, string> = {}
  const flag = (name: string, on: boolean): void => {
    if (on) attributes[name] = ''
  }
  const choice = (name: string, value: string | number, fallback: string | number): void => {
    if (value !== fallback) attributes[name] = String(value)
  }
  choice('data-text-scale', preferences.textScale, DEFAULT_PREFERENCES.textScale)
  choice('data-font', preferences.readingFont, DEFAULT_PREFERENCES.readingFont)
  choice('data-color-vision', preferences.colorVision, DEFAULT_PREFERENCES.colorVision)
  choice('data-accent', preferences.accent, DEFAULT_PREFERENCES.accent)
  choice('data-density', preferences.density, DEFAULT_PREFERENCES.density)
  choice('data-background', preferences.background, DEFAULT_PREFERENCES.background)
  flag('data-wide-spacing', preferences.wideSpacing)
  flag('data-bold-text', preferences.boldText)
  flag('data-underline-links', preferences.underlineLinks)
  flag('data-high-contrast', preferences.highContrast)
  flag('data-signals', preferences.signalSymbols || preferences.colorVision !== 'standard')
  flag('data-solid-surfaces', preferences.solidSurfaces)
  flag('data-reduce-motion', preferences.reduceMotion)
  flag('data-strong-focus', preferences.strongFocus)
  flag('data-large-targets', preferences.largeTargets)
  return attributes
}
