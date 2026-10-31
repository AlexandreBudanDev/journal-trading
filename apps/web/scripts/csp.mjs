// Génère l'en-tête Content-Security-Policy du front après `nuxt generate`.
//
// Pourquoi : Nuxt injecte des scripts inline (config runtime, importmap). Plutôt que d'autoriser
// 'unsafe-inline', on autorise uniquement CES scripts via leur empreinte SHA-256, recalculée à chaque build.
// Usage : node scripts/csp.mjs <dossier public> <fichier de sortie Caddy>
import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const [publicDir = '.output/public', outputFile = 'csp.caddy'] = process.argv.slice(2)

/** Liste récursive des fichiers HTML générés. */
async function htmlFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) return htmlFiles(path)
      return entry.name.endsWith('.html') ? [path] : []
    }),
  )
  return nested.flat()
}

// Scripts inline exécutables (on ignore les blocs JSON de données, non exécutés).
const INLINE_SCRIPT =
  /<script(?![^>]*\bsrc=)(?![^>]*type="application\/json")[^>]*>([\s\S]*?)<\/script>/g

const hashes = new Set()
for (const file of await htmlFiles(publicDir)) {
  const html = await readFile(file, 'utf8')
  for (const [, content] of html.matchAll(INLINE_SCRIPT)) {
    if (content) hashes.add(`'sha256-${createHash('sha256').update(content).digest('base64')}'`)
  }
}

const policy = [
  "default-src 'self'",
  `script-src 'self' ${[...hashes].join(' ')}`.trim(),
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ')

await writeFile(outputFile, `header Content-Security-Policy "${policy}"\n`)
console.log(`CSP générée (${hashes.size} script(s) inline autorisé(s)) → ${outputFile}`)
