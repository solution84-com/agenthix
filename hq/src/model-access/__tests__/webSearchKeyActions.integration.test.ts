/**
 * Saving and removing the web search key against the real test database (adr-0094): the key is checked with Exa, a
 * stand-in that answers as Exa does, then stored encrypted as a Provider row; a key Exa refuses, or that could not be
 * checked, is not stored; one saved without checking asks Exa nothing; removing it deletes the row. Only an admin may.
 */
process.env.SECRETS_MASTER_KEY = Buffer.alloc(32, 5).toString('base64')

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { prisma } from '../../test/db'
import { createUserWithRole } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const { prisma } = await import('../../test/db')
  const { HttpError } = await vi.importActual<typeof import('wasp/server')>('wasp/server')
  return { prisma, HttpError }
})

import { deleteWebSearchKey, setWebSearchKey, KEY_NOT_CHECKED, KEY_REFUSED } from '../webSearchKeyActions'
import { EXA_SEARCH_URL } from '../webSearchKeyCheck'
import { getWebSearchKey, hasWebSearchKey } from '../../server/providerService'

const KEY = 'exa-0123456789abcdef0123'
const NEW_KEY = 'exa-fedcba98765432100000'

let admin: { id: string }
let member: { id: string }
const as = (user: { id: string }) => ({ user }) as unknown as Parameters<typeof setWebSearchKey>[1]
const rows = () => prisma.provider.findMany({ where: { name: 'exa' } })
const answer = (status: number, body: unknown = {}) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }))
const refusalOf = (p: unknown) => Promise.resolve(p).then(() => null, (e: unknown) => e as { statusCode: number; message: string; data?: unknown })

beforeEach(async () => {
  admin = await createUserWithRole('ADMIN')
  member = await createUserWithRole('MEMBER')
})
afterEach(() => vi.unstubAllGlobals())

describe('saving the web search key against the database @SC-2142', () => {
  it('checks the key with Exa, then stores it encrypted, and a later key replaces it', async () => {
    const exa = answer(200, { results: [] })
    vi.stubGlobal('fetch', exa)
    expect(await setWebSearchKey({ secret: ` ${KEY} ` }, as(admin))).toEqual({ ok: true })
    expect(exa).toHaveBeenCalledTimes(1)
    expect(exa.mock.calls[0]![0]).toBe(EXA_SEARCH_URL)
    expect((exa.mock.calls[0]![1].headers as Record<string, string>)['x-api-key']).toBe(KEY)
    const stored = await rows()
    expect(stored).toHaveLength(1)
    expect(stored[0]!.apiKey).not.toContain(KEY)
    expect(await getWebSearchKey()).toBe(KEY)
    expect(await hasWebSearchKey()).toBe(true)

    await setWebSearchKey({ secret: NEW_KEY }, as(admin))
    expect(await rows()).toHaveLength(1)
    expect(await getWebSearchKey()).toBe(NEW_KEY)
  })

  it('stores nothing, and keeps the key it had, when Exa refuses the new one, saying so in its words with the key out of them', async () => {
    vi.stubGlobal('fetch', answer(200))
    await setWebSearchKey({ secret: KEY }, as(admin))
    vi.stubGlobal('fetch', answer(401, { error: `Invalid API key ${NEW_KEY}`, tag: 'INVALID_API_KEY' }))
    const err = await refusalOf(setWebSearchKey({ secret: NEW_KEY }, as(admin)))
    expect(err).toMatchObject({ statusCode: 422, data: { code: 'refused_by_vendor' } })
    expect(err!.message).toBe(`${KEY_REFUSED} Exa says: Invalid API key …`)
    expect(err!.message).not.toContain(NEW_KEY)
    expect(await getWebSearchKey()).toBe(KEY)
  })

  it.each([['Exa fails', () => answer(503)], ['Exa does not answer', () => vi.fn().mockRejectedValue(Object.assign(new Error('timed out'), { name: 'TimeoutError' }))]])(
    'stores nothing when the key could not be checked because %s, and says so', async (_what, exa) => {
      vi.stubGlobal('fetch', exa())
      const err = await refusalOf(setWebSearchKey({ secret: KEY }, as(admin)))
      expect(err).toMatchObject({ statusCode: 502, message: KEY_NOT_CHECKED, data: { code: 'not_checked' } })
      expect(await rows()).toHaveLength(0)
      expect(await hasWebSearchKey()).toBe(false)
    })

  it('saves it anyway, asking Exa nothing, when told to', async () => {
    const exa = answer(503)
    vi.stubGlobal('fetch', exa)
    expect(await setWebSearchKey({ secret: KEY, unchecked: true }, as(admin))).toEqual({ ok: true })
    expect(exa).not.toHaveBeenCalled()
    expect(await getWebSearchKey()).toBe(KEY)
  })

  it('removes it, and removing one that is not there is no error', async () => {
    vi.stubGlobal('fetch', answer(200))
    await setWebSearchKey({ secret: KEY }, as(admin))
    expect(await deleteWebSearchKey(undefined, as(admin))).toEqual({ ok: true })
    expect(await rows()).toHaveLength(0)
    expect(await getWebSearchKey()).toBeNull()
    expect(await deleteWebSearchKey(undefined, as(admin))).toEqual({ ok: true })
  })

  it('is for an admin: a member, and no one signed in, can neither save nor remove it, and Exa is not asked', async () => {
    const exa = answer(200)
    vi.stubGlobal('fetch', exa)
    await setWebSearchKey({ secret: KEY, unchecked: true }, as(admin))
    expect(await refusalOf(setWebSearchKey({ secret: NEW_KEY }, as(member)))).toMatchObject({ statusCode: 403 })
    expect(await refusalOf(deleteWebSearchKey(undefined, as(member)))).toMatchObject({ statusCode: 403 })
    expect(await refusalOf(setWebSearchKey({ secret: NEW_KEY }, {} as never))).toMatchObject({ statusCode: 401 })
    expect(exa).not.toHaveBeenCalled()
    expect(await getWebSearchKey()).toBe(KEY)
  })

  it('refuses an empty key before asking Exa anything', async () => {
    const exa = answer(200)
    vi.stubGlobal('fetch', exa)
    expect(await refusalOf(setWebSearchKey({ secret: '   ' }, as(admin)))).toMatchObject({ statusCode: 400 })
    expect(exa).not.toHaveBeenCalled()
  })
})
