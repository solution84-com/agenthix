import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ identity: vi.fn(), left: { n: 5 } }))
vi.mock('wasp/server', () => ({
  HttpError: class extends Error { constructor(readonly statusCode: number, message: string, readonly data?: unknown) { super(message) } },
  prisma: { authIdentity: { findFirst: db.identity } },
}))
vi.mock('wasp/auth/password', () => ({ verifyPassword: async (hashed: string, given: string) => { if (hashed !== `hash of ${given}`) throw new Error('no') } }))
vi.mock('../../server/rateLimit', () => ({ consumeRateLimit: async () => db.left.n-- > 0, giveBackRateLimit: async () => { db.left.n++ } }))

import { PROOF_LIFE_MS, proveItIsMe, requireProof } from '../freshProof'

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-12-24T00:00:00Z') })
  db.left.n = 5
  db.identity.mockResolvedValue({ providerData: JSON.stringify({ hashedPassword: 'hash of right' }) })
})
afterEach(() => { vi.useRealTimers() })

describe('proving who you are again @SC-2653', () => {
  it('takes the password, for that person alone and a few minutes', async () => {
    const { proof, until } = await proveItIsMe('ana', 'right')
    expect(until.getTime() - Date.now()).toBe(PROOF_LIFE_MS)
    expect(() => requireProof('ana', proof)).not.toThrow()
    expect(() => requireProof('ben', proof)).toThrow(/Confirm that it is you.*Nothing was changed/)
    vi.advanceTimersByTime(PROOF_LIFE_MS)
    expect(() => requireProof('ana', proof)).toThrow(/Confirm that it is you/)
  })

  it('takes nothing else for a proof', () => {
    for (const not of [undefined, null, '', 'guess', {}, ['x']]) expect(() => requireProof('ana', not)).toThrow(/Confirm/)
  })

  it('refuses a wrong password, and any at all after five', async () => {
    for (const bad of [undefined, '', { a: 1 }]) await expect(proveItIsMe('ana', bad)).rejects.toMatchObject({ statusCode: 400 })
    for (let i = 0; i < 5; i++) await expect(proveItIsMe('ana', 'wrong')).rejects.toMatchObject({ statusCode: 400 })
    await expect(proveItIsMe('ana', 'right')).rejects.toMatchObject({ statusCode: 429 })
  })

  it('refuses an account with no password', async () => {
    db.identity.mockResolvedValue(null)
    await expect(proveItIsMe('ana', 'right')).rejects.toMatchObject({ statusCode: 400 })
  })
})
