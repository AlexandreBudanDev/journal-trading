import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadEnv } from '../src/config/env.js'

const base = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  APP_ORIGIN: 'http://localhost:3000',
}
const dir = mkdtempSync(join(tmpdir(), 'tj-env-'))
const secretFile = (name: string, content: string): string => {
  const path = join(dir, name)
  writeFileSync(path, content)
  return path
}

describe('secrets en fichiers', () => {
  it('lit la valeur telle quelle, « $ » compris, sans le saut de ligne final', () => {
    const env = loadEnv({
      ...base,
      CAPITAL_API_KEY_FILE: secretFile('key', 'cle-123\n'),
      CAPITAL_IDENTIFIER_FILE: secretFile('id', 'moi@example.com'),
      CAPITAL_API_PASSWORD_FILE: secretFile('password', 'a$Xyz9 b${X}\r\n'),
    })
    expect(env.CAPITAL_API_KEY).toBe('cle-123')
    expect(env.CAPITAL_IDENTIFIER).toBe('moi@example.com')
    expect(env.CAPITAL_API_PASSWORD).toBe('a$Xyz9 b${X}')
  })

  it('traite un fichier vide comme une fonctionnalité désactivée', () => {
    const env = loadEnv({ ...base, CAPITAL_API_KEY_FILE: secretFile('empty', '') })
    expect(env.CAPITAL_API_KEY).toBeUndefined()
  })

  it('échoue au démarrage sur un fichier absent, sans rien révéler d’autre que le chemin', () => {
    expect(() =>
      loadEnv({
        ...base,
        CAPITAL_API_PASSWORD_FILE: join(dir, 'absent'),
        CAPITAL_API_KEY: 'secret',
      }),
    ).toThrow(/CAPITAL_API_PASSWORD_FILE : fichier illisible/)
  })

  it('garde la variable d’environnement quand aucun fichier n’est indiqué', () => {
    expect(loadEnv({ ...base, CAPITAL_API_PASSWORD: 'p$x' }).CAPITAL_API_PASSWORD).toBe('p$x')
  })
})
