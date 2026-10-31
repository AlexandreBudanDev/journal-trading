import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globalSetup: ['./test/global-setup.ts'],
    // Les tests d'intégration partagent une base : exécution séquentielle pour éviter les interférences.
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL:
        process.env.TEST_DATABASE_URL ?? 'postgres://journal:journal@localhost:5432/journal_test',
      APP_ORIGIN: 'http://localhost:3000',
    },
  },
})
