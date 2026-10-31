import { FetchError } from 'ofetch'
import type { ApiError } from '@tj/shared'

/**
 * Client HTTP unique du front. Même origine que l'API (proxy dev / Caddy en prod),
 * donc le cookie de session part automatiquement.
 */
export const api = $fetch.create({
  baseURL: '/api',
  credentials: 'same-origin',
})

/** Extrait un message lisible d'une erreur d'appel API, quel qu'en soit le type. */
export function apiErrorMessage(error: unknown, fallback = 'Une erreur est survenue.'): string {
  if (error instanceof FetchError) {
    const data = error.data as Partial<ApiError> | undefined
    if (data?.error?.message) return data.error.message
    if (!error.response) return 'Serveur injoignable. Vérifie ta connexion.'
  }
  return fallback
}

export const isUnauthorized = (error: unknown): boolean =>
  error instanceof FetchError && error.statusCode === 401
