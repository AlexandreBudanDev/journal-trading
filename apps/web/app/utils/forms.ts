/** Champ numérique de formulaire : vide → null (v-model.number renvoie '' pour un champ vide). */
export const numberOrNull = (value: unknown): number | null =>
  value === '' || value === null || value === undefined || Number.isNaN(value)
    ? null
    : Number(value)

/** Champ texte de formulaire : chaîne vide ou blanche → null, pour ne pas stocker de texte vide. */
export const textOrNull = (value: string | null | undefined): string | null => {
  const trimmed = value?.trim() ?? ''
  return trimmed === '' ? null : trimmed
}

/** Détails de validation renvoyés par l'API → message par champ. */
export function fieldErrorsFrom(details: unknown): Record<string, string> {
  if (!Array.isArray(details)) return {}
  const errors: Record<string, string> = {}
  for (const issue of details as { path?: unknown; message?: unknown }[]) {
    const path = Array.isArray(issue.path) ? issue.path.join('.') : issue.path
    if (typeof path === 'string' && typeof issue.message === 'string' && !errors[path]) {
      errors[path] = issue.message
    }
  }
  return errors
}
