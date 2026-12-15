import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const db = vi.hoisted(() => ({ findFirst: vi.fn() }))
vi.mock('wasp/server', () => ({ prisma: { org: { findFirst: db.findFirst } } }))

import {
  forgetFeatureSwitches, freshFeatureSwitches, isOrgFeatureOn, orgFeatureSwitches, readStoredSwitches, switchesOf,
  SWITCHES_CACHE_MS,
} from '../switches'

beforeEach(() => { forgetFeatureSwitches(); db.findFirst.mockReset() })
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs() })

describe("the organisation's stored switches @SC-1768", () => {
  it('keeps a listed flag with a boolean, and who changed it and when', () => {
    const at = '2026-11-03T10:00:00.000Z'
    expect(readStoredSwitches({ marketplace: { on: true, byUserId: 'u1', at } }))
      .toEqual({ marketplace: { on: true, byUserId: 'u1', at } })
  })

  it('ignores a flag no longer listed, a value of another shape, and inherited properties', () => {
    const inherited = Object.create({ marketplace: { on: true } })
    expect(readStoredSwitches({ gone: { on: true }, usageBilling: { on: 'yes' }, marketplace: true })).toEqual({})
    expect(readStoredSwitches(inherited)).toEqual({})
    for (const raw of [null, 'x', 1, [], undefined]) expect(readStoredSwitches(raw)).toEqual({})
  })

  it('reads as the rule takes them', () => {
    const at = '2026-11-03T10:00:00.000Z'
    expect(switchesOf({ marketplace: { on: false, byUserId: null, at } })).toEqual({ marketplace: false })
  })
})

describe("a developer's DEV_FEATURES over the organisation's switches @SC-1768", () => {
  const at = '2026-12-16T10:00:00.000Z'

  it('switches its flags on in a development build, over a stored switch off, and leaves the rest as stored', () => {
    expect(switchesOf({ cloud: { on: false, byUserId: 'u1', at }, marketplace: { on: false, byUserId: null, at } },
      { NODE_ENV: 'development', DEV_FEATURES: 'cloud' })).toEqual({ cloud: true, marketplace: false })
  })

  it('is ignored in a test run and in production', () => {
    for (const NODE_ENV of ['test', 'production']) {
      expect(switchesOf({ cloud: { on: false, byUserId: null, at } }, { NODE_ENV, DEV_FEATURES: 'cloud' })).toEqual({ cloud: false })
    }
  })

  it('is in the switches hq checks and sends to its sites with each instruction', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    vi.stubEnv('DEV_FEATURES', 'usageBilling, nope')
    db.findFirst.mockResolvedValueOnce({ featureSwitches: { usageBilling: { on: false } } })
    expect(await orgFeatureSwitches()).toEqual({ usageBilling: true })
    expect(await isOrgFeatureOn('usageBilling')).toBe(true)
  })
})

describe('reading the switches @SC-1768', () => {
  it('reads the database once every few seconds, and shares a read under way', async () => {
    vi.useFakeTimers()
    db.findFirst.mockResolvedValue({ featureSwitches: { marketplace: { on: true } } })
    expect(freshFeatureSwitches()).toBeNull()
    const [a, b] = await Promise.all([orgFeatureSwitches(), orgFeatureSwitches()])
    expect(a).toEqual({ marketplace: true })
    expect(b).toBe(a)
    expect(freshFeatureSwitches()).toEqual({ marketplace: true })
    await orgFeatureSwitches()
    expect(db.findFirst).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(SWITCHES_CACHE_MS + 1)
    expect(freshFeatureSwitches()).toBeNull()
    await orgFeatureSwitches()
    expect(db.findFirst).toHaveBeenCalledTimes(2)
  })

  it('reads again at once once forgotten, as after a switch changes', async () => {
    db.findFirst.mockResolvedValueOnce({ featureSwitches: {} }).mockResolvedValueOnce({ featureSwitches: { marketplace: { on: true } } })
    expect(await orgFeatureSwitches()).toEqual({})
    forgetFeatureSwitches()
    expect(await orgFeatureSwitches()).toEqual({ marketplace: true })
  })

  it('does not keep a read that was under way when the copy was forgotten', async () => {
    let finish!: (row: unknown) => void
    db.findFirst.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    const old = orgFeatureSwitches()
    forgetFeatureSwitches()
    db.findFirst.mockResolvedValueOnce({ featureSwitches: {} })
    expect(await orgFeatureSwitches()).toEqual({})
    finish({ featureSwitches: { marketplace: { on: true } } })
    expect(await old).toEqual({ marketplace: true })
    expect(freshFeatureSwitches()).toEqual({})
  })

  it('keeps no failed read: the caller sees the error, and the next asks again', async () => {
    db.findFirst.mockRejectedValueOnce(new Error('database down')).mockResolvedValueOnce(null)
    await expect(orgFeatureSwitches()).rejects.toThrow('database down')
    expect(await orgFeatureSwitches()).toEqual({})
  })

  it('decides a flag by the rule with them: a flag stays off in a test run unless switched on', async () => {
    db.findFirst.mockResolvedValueOnce(null)
    expect(await isOrgFeatureOn('marketplace')).toBe(false)
    forgetFeatureSwitches()
    db.findFirst.mockResolvedValueOnce({ featureSwitches: { marketplace: { on: true, byUserId: 'u1', at: 'x' } } })
    expect(await isOrgFeatureOn('marketplace')).toBe(true)
  })
})
