import { DEFAULT_PREFERENCES } from '@tj/shared'
import { eq } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { sessions, users } from '../src/db/schema/index.js'
import { AuthRepository } from '../src/modules/auth/auth.repository.js'
import { AuthService } from '../src/modules/auth/auth.service.js'
import { createTestContext, resetDatabase, sessionCookieFrom, type TestContext } from './helpers.js'

const EMAIL = 'trader@example.com'
const PASSWORD = 'un-mot-de-passe-solide'
const NEW_PASSWORD = 'un-tout-nouveau-secret'

let ctx: TestContext
let service: AuthService
let cookie: string

/** Une adresse par test : le plafond de 5 essais par minute se compte par IP. */
let nextIp = 0
const freshIp = (): string => `10.0.0.${(nextIp += 1)}`

async function logIn(email = EMAIL, password = PASSWORD) {
  return ctx.app.inject({
    method: 'POST',
    url: '/api/auth/login',
    remoteAddress: freshIp(),
    payload: { email, password },
  })
}

const authed = (
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  url: string,
  payload?: object,
) =>
  ctx.app.inject({
    method,
    url: `/api/profile${url}`,
    headers: { cookie },
    remoteAddress: freshIp(),
    ...(payload ? { payload } : {}),
  })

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
  cookie = sessionCookieFrom((await logIn()).headers['set-cookie'])
})

describe('protection', () => {
  it.each([
    ['PATCH', '/api/profile'],
    ['PUT', '/api/profile/preferences'],
    ['POST', '/api/profile/email'],
    ['POST', '/api/profile/password'],
    ['GET', '/api/profile/security'],
    ['DELETE', '/api/profile/sessions'],
  ] as const)('%s %s refuse un anonyme avant de valider', async (method, url) => {
    const response = await ctx.app.inject({ method, url, payload: {} })
    expect(response.statusCode).toBe(401)
  })
})

describe('profil', () => {
  it('enregistre le nom affiché, le retire avec une chaîne vide', async () => {
    const named = await authed('PATCH', '', { displayName: '  Alex  ' })
    expect(named.json().user.displayName).toBe('Alex')

    const cleared = await authed('PATCH', '', { displayName: '' })
    expect(cleared.json().user.displayName).toBeNull()
  })

  it('refuse un nom trop long', async () => {
    const response = await authed('PATCH', '', { displayName: 'x'.repeat(61) })
    expect(response.statusCode).toBe(400)
  })
})

describe('préférences', () => {
  it('sont renvoyées à /me après enregistrement', async () => {
    const preferences = { ...DEFAULT_PREFERENCES, textScale: 150, colorVision: 'tritanopia' }
    expect((await authed('PUT', '/preferences', preferences)).statusCode).toBe(200)

    const me = await ctx.app.inject({ url: '/api/auth/me', headers: { cookie } })
    expect(me.json().user.preferences).toEqual(preferences)
  })

  it('refusent une valeur hors liste', async () => {
    const response = await authed('PUT', '/preferences', { ...DEFAULT_PREFERENCES, textScale: 90 })
    expect(response.statusCode).toBe(400)
  })

  it('survivent à un document stocké périmé', async () => {
    await ctx.database.db.update(users).set({ preferences: { textScale: 130, retire: true } })
    const me = await ctx.app.inject({ url: '/api/auth/me', headers: { cookie } })
    expect(me.json().user.preferences).toEqual({ ...DEFAULT_PREFERENCES, textScale: 130 })
  })
})

describe('changement d’e-mail', () => {
  it('exige le mot de passe, normalise, et permet de se reconnecter', async () => {
    const wrong = await authed('POST', '/email', {
      email: 'nouveau@example.com',
      currentPassword: 'mauvais',
    })
    expect(wrong.statusCode).toBe(400)
    expect(wrong.json().error.details[0].path).toBe('currentPassword')

    const done = await authed('POST', '/email', {
      email: ' Nouveau@Example.com ',
      currentPassword: PASSWORD,
    })
    expect(done.json().user.email).toBe('nouveau@example.com')
    expect((await logIn('nouveau@example.com')).statusCode).toBe(200)
  })

  it('refuse un e-mail déjà pris', async () => {
    await service.createUser('autre@example.com', PASSWORD)
    const response = await authed('POST', '/email', {
      email: 'autre@example.com',
      currentPassword: PASSWORD,
    })
    expect(response.statusCode).toBe(409)
  })
})

describe('changement de mot de passe', () => {
  it('garde cette session, révoque les autres et remplace le mot de passe', async () => {
    const other = sessionCookieFrom((await logIn()).headers['set-cookie'])

    const response = await authed('POST', '/password', {
      currentPassword: PASSWORD,
      newPassword: NEW_PASSWORD,
    })
    expect(response.statusCode).toBe(204)

    const me = (session: string) =>
      ctx.app.inject({ url: '/api/auth/me', headers: { cookie: session } })
    expect((await me(cookie)).statusCode).toBe(200)
    expect((await me(other)).statusCode).toBe(401)
    expect((await logIn(EMAIL, PASSWORD)).statusCode).toBe(401)
    expect((await logIn(EMAIL, NEW_PASSWORD)).statusCode).toBe(200)
  })

  it('refuse un mot de passe actuel erroné sans fermer la session', async () => {
    const response = await authed('POST', '/password', {
      currentPassword: 'mauvais',
      newPassword: NEW_PASSWORD,
    })
    expect(response.statusCode).toBe(400)
    expect(response.json().error.details[0].path).toBe('currentPassword')
    expect((await authed('GET', '/security')).statusCode).toBe(200)
  })

  it('applique la politique de mot de passe', async () => {
    const tooShort = await authed('POST', '/password', {
      currentPassword: PASSWORD,
      newPassword: 'court',
    })
    expect(tooShort.statusCode).toBe(400)

    const same = await authed('POST', '/password', {
      currentPassword: PASSWORD,
      newPassword: PASSWORD,
    })
    expect(same.statusCode).toBe(400)
    expect(same.json().error.details[0].path).toBe('newPassword')
  })

  it('plafonne les essais par adresse', async () => {
    const attempt = () =>
      ctx.app.inject({
        method: 'POST',
        url: '/api/profile/password',
        headers: { cookie },
        remoteAddress: '10.9.9.9',
        payload: { currentPassword: 'mauvais', newPassword: NEW_PASSWORD },
      })
    for (let i = 0; i < 5; i += 1) await attempt()
    expect((await attempt()).statusCode).toBe(429)
  })
})

describe('sessions', () => {
  it('compte et révoque les autres appareils, pas celui-ci', async () => {
    await logIn()
    await logIn()
    expect((await authed('GET', '/security')).json()).toMatchObject({
      otherSessions: 2,
      passwordChangedAt: null,
    })

    const revoked = await authed('DELETE', '/sessions')
    expect(revoked.json()).toEqual({ revoked: 2 })
    expect((await authed('GET', '/security')).json().otherSessions).toBe(0)
  })

  it('ne touche pas aux sessions d’un autre compte', async () => {
    await service.createUser('autre@example.com', PASSWORD)
    await logIn('autre@example.com')
    await authed('DELETE', '/sessions')

    const [autre] = await ctx.database.db
      .select()
      .from(users)
      .where(eq(users.email, 'autre@example.com'))
    const left = await ctx.database.db.select().from(sessions).where(eq(sessions.userId, autre!.id))
    expect(left).toHaveLength(1)
  })
})
