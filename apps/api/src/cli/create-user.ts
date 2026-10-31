import { createInterface } from 'node:readline/promises'
import { stdin, stdout } from 'node:process'
import { ZodError } from 'zod'
import { loadEnv } from '../config/env.js'
import { createDatabase } from '../db/client.js'
import { AuthRepository } from '../modules/auth/auth.repository.js'
import { AuthService } from '../modules/auth/auth.service.js'

/**
 * Création de compte en ligne de commande. Il n'y a volontairement aucune route d'inscription :
 * l'app est mono-utilisateur et exposée sur Internet, donc pas de surface d'attaque inutile.
 *
 * Usage : pnpm user:create  (ou TJ_EMAIL / TJ_PASSWORD en variables pour un usage non interactif)
 */
async function promptHidden(question: string): Promise<string> {
  // Masque la saisie du mot de passe dans le terminal.
  const rl = createInterface({ input: stdin, output: stdout, terminal: true })
  const write = (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput
  ;(rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
    write.call(rl, s.startsWith(question) ? s : '*')
  }
  const answer = await rl.question(question)
  rl.close()
  stdout.write('\n')
  return answer
}

async function main(): Promise<void> {
  const env = loadEnv()
  const email =
    process.env.TJ_EMAIL ??
    (await (async () => {
      const rl = createInterface({ input: stdin, output: stdout })
      const value = await rl.question('E-mail : ')
      rl.close()
      return value
    })())
  const password =
    process.env.TJ_PASSWORD ?? (await promptHidden('Mot de passe (12 caractères min.) : '))

  const database = createDatabase(env.DATABASE_URL)
  try {
    const service = new AuthService(new AuthRepository(database.db), {
      sessionTtlDays: env.SESSION_TTL_DAYS,
    })
    const user = await service.createUser(email, password)
    console.log(`Compte créé : ${user.email}`)
  } finally {
    await database.close()
  }
}

main().catch((error: unknown) => {
  const message =
    error instanceof ZodError
      ? error.issues.map((issue) => issue.message).join(' ')
      : error instanceof Error
        ? error.message
        : String(error)
  console.error(`Échec : ${message}`)
  process.exitCode = 1
})
