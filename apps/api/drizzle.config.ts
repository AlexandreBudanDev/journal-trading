import { defineConfig } from 'drizzle-kit'

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/db/schema/index.ts',
  out: './drizzle',
  casing: 'snake_case',
  dbCredentials: {
    // Seule la génération de migrations lit ce fichier ; l'URL n'est pas requise pour `generate`.
    url: process.env.DATABASE_URL ?? 'postgres://localhost:5432/journal',
  },
  strict: true,
})
