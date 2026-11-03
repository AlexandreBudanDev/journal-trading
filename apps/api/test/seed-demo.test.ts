import { count, eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { DEMO_EMAIL, seedDemo } from '../src/cli/seed-demo.js'
import { loadEnv } from '../src/config/env.js'
import { marketCandles, trades, tradingDays, users } from '../src/db/schema/index.js'
import { AuthRepository } from '../src/modules/auth/auth.repository.js'
import { AuthService } from '../src/modules/auth/auth.service.js'
import { createTestContext, resetDatabase, type TestContext } from './helpers.js'

const PASSWORD = 'un-mot-de-passe-solide'

let ctx: TestContext
let auth: AuthService

beforeAll(async () => {
  ctx = await createTestContext()
  auth = new AuthService(new AuthRepository(ctx.database.db), { sessionTtlDays: 30 })
})
beforeEach(() => resetDatabase(ctx.database))
afterAll(async () => {
  await ctx.app.close()
  await ctx.database.close()
})

const rows = async (
  table: typeof trades | typeof tradingDays | typeof users | typeof marketCandles,
) => {
  const [row] = await ctx.database.db.select({ total: count() }).from(table)
  return row?.total
}

describe('compte de démonstration', () => {
  it('se régénère à l’identique sans toucher aux autres comptes', async () => {
    const { db } = ctx.database
    const other = await auth.createUser('trader@example.com', PASSWORD)

    const first = await seedDemo(db, loadEnv(), PASSWORD)
    const second = await seedDemo(db, loadEnv(), PASSWORD)

    expect(second).toEqual(first)
    expect(first.sessions).toBeGreaterThan(25)
    expect(await rows(users)).toBe(2)
    expect(await rows(tradingDays)).toBe(first.sessions)
    expect(await rows(trades)).toBe(first.trades)
    expect(await db.select().from(users).where(eq(users.id, other.id))).toHaveLength(1)
    await expect(auth.login(DEMO_EMAIL, PASSWORD)).resolves.toBeDefined()

    // Les bougies suivent les trades, et ne s'empilent pas d'une génération à l'autre.
    const candleCount = await rows(marketCandles)
    expect(candleCount).toBeGreaterThan(0)
    await seedDemo(db, loadEnv(), PASSWORD)
    expect(await rows(marketCandles)).toBe(candleCount)
  }, 30_000)
})
