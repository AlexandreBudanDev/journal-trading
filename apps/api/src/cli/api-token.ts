import { ZodError } from 'zod'
import { loadEnv } from '../config/env.js'
import { createDatabase } from '../db/client.js'
import { McpRepository } from '../modules/mcp/mcp.repository.js'
import { ApiTokenService } from '../modules/mcp/mcp.service.js'

/**
 * Jetons d'accès au serveur MCP, en ligne de commande comme les comptes : aucune route web ne les crée.
 * Pas de script `token` : pnpm transmet cette commande à `npm token`, qui demanderait le mot de passe npm.
 *
 *   pnpm mcp:token create <e-mail> "<nom>"   affiche le jeton une seule fois
 *   pnpm mcp:token list <e-mail>
 *   pnpm mcp:token revoke <e-mail> <id>
 */
const USAGE =
  'Usage : pnpm mcp:token create <e-mail> "<nom>" | list <e-mail> | revoke <e-mail> <id>'

async function main(): Promise<void> {
  const [command, email, arg] = process.argv.slice(2)
  if (!command || !email) throw new Error(USAGE)
  const env = loadEnv()
  const database = createDatabase(env.DATABASE_URL)
  const service = new ApiTokenService(new McpRepository(database.db))
  try {
    if (command === 'create') {
      const { token, row } = await service.create(email, arg ?? '')
      console.log(`Jeton « ${row.name} » créé (${row.id}). Il ne sera plus jamais affiché :`)
      console.log(token)
    } else if (command === 'list') {
      for (const row of await service.list(email)) {
        const state = row.revokedAt ? 'révoqué' : 'actif'
        const used = row.lastUsedAt?.toISOString() ?? 'jamais'
        console.log(`${row.id}  ${state}  ${row.name}  (dernier usage : ${used})`)
      }
    } else if (command === 'revoke' && arg) {
      await service.revoke(email, arg)
      console.log('Jeton révoqué.')
    } else {
      throw new Error(USAGE)
    }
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
