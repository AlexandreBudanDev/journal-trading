import { eq } from 'drizzle-orm'
import { DEFAULT_PREFERENCES } from '@tj/shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { ZodError } from 'zod'
import { emotions, setups, users } from '../src/db/schema/index.js'
import { AuthRepository } from '../src/modules/auth/auth.repository.js'
import { AuthService } from '../src/modules/auth/auth.service.js'
import { ConflictError } from '../src/shared/errors.js'
import { createTestContext, resetDatabase, sessionCookieFrom, type TestContext } from './helpers.js'

const EMAIL = 'trader@example.com'
const PASSWORD = 'un-mot-de-passe-solide'

let ctx: TestContext
let service: AuthService

beforeAll(async () => {
  ctx = await createTestContext()
  service = new AuthService(new AuthRepository(ctx.database.db), { sessionTtlDays: 30 })
})

afterAll(async () => {
  await ctx.app.close()
  await ctx.database.close()
})

beforeEach(async () => {
  await resetDatabase(ctx.database)
  await service.createUser(EMAIL, PASSWORD)
})

const login = (email = EMAIL, password = PASSWORD, ip = '10.0.0.1') =>
  ctx.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    payload: { email, password },
    remoteAddress: ip,
  })

describe('création de compte', () => {
  it('crée les référentiels par défaut', async () => {
    const [user] = await ctx.database.db.select().from(users).where(eq(users.email, EMAIL))
    const userSetups = await ctx.database.db
      .select()
      .from(setups)
      .where(eq(setups.userId, user!.id))
    const userEmotions = await ctx.database.db
      .select()
      .from(emotions)
      .where(eq(emotions.userId, user!.id))
    expect(userSetups.length).toBeGreaterThan(0)
    expect(userEmotions.length).toBeGreaterThan(0)
    expect(user!.passwordHash).toMatch(/^\$argon2id\$/)
  })

  it('refuse un doublon, y compris avec une casse différente', async () => {
    await expect(service.createUser('Trader@Example.com', PASSWORD)).rejects.toBeInstanceOf(
      ConflictError,
    )
  })

  it('refuse un mot de passe trop court', async () => {
    await expect(service.createUser('autre@example.com', 'court')).rejects.toBeInstanceOf(ZodError)
  })
})

describe('cache HTTP', () => {
  it('interdit la mise en cache des réponses, y compris en erreur', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/auth/me' })
    expect(response.statusCode).toBe(401)
    expect(response.headers['cache-control']).toBe('no-store')
  })
})

describe('POST /api/auth/login', () => {
  it('ouvre une session avec un cookie httpOnly SameSite=Strict', async () => {
    const response = await login()
    expect(response.statusCode).toBe(200)
    expect(response.json()).toMatchObject({ user: { email: EMAIL } })
    const cookie = String(response.headers['set-cookie'])
    expect(cookie).toMatch(/HttpOnly/i)
    expect(cookie).toMatch(/SameSite=Strict/i)
  })

  it('accepte un e-mail saisi avec majuscules et espaces', async () => {
    expect((await login('  TRADER@example.com ')).statusCode).toBe(200)
  })

  it('renvoie la même erreur pour un mauvais mot de passe et un compte inconnu', async () => {
    const wrongPassword = await login(EMAIL, 'mauvais-mot-de-passe')
    const unknownUser = await login('inconnu@example.com', PASSWORD, '10.0.0.2')
    expect(wrongPassword.statusCode).toBe(401)
    expect(unknownUser.statusCode).toBe(401)
    expect(wrongPassword.json()).toEqual(unknownUser.json())
  })

  it('rejette un corps invalide', async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'pas-un-email' },
      remoteAddress: '10.0.0.3',
    })
    expect(response.statusCode).toBe(400)
    expect(response.json().error.code).toBe('VALIDATION_ERROR')
  })

  it('limite les tentatives de connexion par IP', async () => {
    const ip = '10.0.0.99'
    const statuses: number[] = []
    for (let attempt = 0; attempt < 6; attempt++) {
      statuses.push((await login(EMAIL, 'mauvais-mot-de-passe', ip)).statusCode)
    }
    expect(statuses.slice(0, 5).every((s) => s === 401)).toBe(true)
    expect(statuses[5]).toBe(429)
  })

  it('refuse une écriture venant d’une origine étrangère', async () => {
    const response = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      headers: { origin: 'https://site-malveillant.example' },
      payload: { email: EMAIL, password: PASSWORD },
      remoteAddress: '10.0.0.4',
    })
    expect(response.statusCode).toBe(403)
  })
})

describe('session', () => {
  it('donne accès à /me puis est révoquée par la déconnexion', async () => {
    const cookie = sessionCookieFrom(
      (await login(EMAIL, PASSWORD, '10.0.0.5')).headers['set-cookie'],
    )

    const me = await ctx.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } })
    expect(me.statusCode).toBe(200)
    expect(me.json()).toEqual({
      user: {
        id: expect.any(String),
        email: EMAIL,
        displayName: null,
        preferences: DEFAULT_PREFERENCES,
      },
    })

    const logout = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      headers: { cookie },
    })
    expect(logout.statusCode).toBe(204)

    const after = await ctx.app.inject({ method: 'GET', url: '/api/auth/me', headers: { cookie } })
    expect(after.statusCode).toBe(401)
  })

  it('refuse /me sans cookie ou avec un jeton forgé', async () => {
    expect((await ctx.app.inject({ method: 'GET', url: '/api/auth/me' })).statusCode).toBe(401)
    const forged = await ctx.app.inject({
      method: 'GET',
      url: '/api/auth/me',
      headers: { cookie: 'tj_session=jeton-invente' },
    })
    expect(forged.statusCode).toBe(401)
  })

  it('refuse une session expirée', async () => {
    const past = new Date('2020-01-01T00:00:00Z')
    const pastService = new AuthService(new AuthRepository(ctx.database.db), {
      sessionTtlDays: 1,
      now: () => past,
    })
    const { token } = await pastService.login(EMAIL, PASSWORD)
    expect(await service.resolveSession(token)).toBeUndefined()
    expect(await service.purgeExpiredSessions()).toBe(1)
  })
})

describe('GET /api/health', () => {
  it('répond ok quand la base est joignable', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/health' })
    expect(response.json()).toEqual({ status: 'ok' })
  })

  it('renvoie une 404 au format ApiError', async () => {
    const response = await ctx.app.inject({ method: 'GET', url: '/api/inexistant' })
    expect(response.statusCode).toBe(404)
    expect(response.json().error.code).toBe('NOT_FOUND')
  })
})
