import { createHash, randomBytes } from 'node:crypto'

/** 256 bits d'entropie : impossible à deviner. Seul le client détient le jeton en clair. */
export const generateSessionToken = (): string => randomBytes(32).toString('base64url')

/** Empreinte stockée en base. SHA-256 suffit ici (entrée aléatoire à haute entropie, pas un mot de passe). */
export const hashSessionToken = (token: string): string =>
  createHash('sha256').update(token).digest('hex')
