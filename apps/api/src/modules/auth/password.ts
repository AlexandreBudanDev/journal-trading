import { hash, verify } from '@node-rs/argon2'

/**
 * Argon2id avec les paramètres recommandés par l'OWASP (19 Mio, 2 itérations).
 * @node-rs/argon2 est précompilé : aucune toolchain C requise, ni sur Windows ni dans l'image Docker.
 */
const ARGON2_OPTIONS = { memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const

export const hashPassword = (password: string): Promise<string> => hash(password, ARGON2_OPTIONS)

export async function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  try {
    return await verify(passwordHash, password)
  } catch {
    // Hash corrompu ou format inconnu : on refuse plutôt que de faire planter la requête.
    return false
  }
}

/**
 * Hash factice vérifié quand l'e-mail est inconnu, pour que la durée de réponse
 * ne révèle pas l'existence d'un compte (attaque temporelle).
 */
let dummyHash: Promise<string> | undefined
export const getDummyHash = (): Promise<string> =>
  (dummyHash ??= hashPassword('dummy-password-for-timing-safety'))
