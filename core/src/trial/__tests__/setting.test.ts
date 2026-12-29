import { describe, expect, it } from 'vitest'
import { isUpgradeTrial, parseStoppedFor, STOPPED_FOR_ENV, stoppedForText, UPGRADE_TRIAL_ENV } from '../setting.js'

describe('the trial of a new version', () => {
  it('is on only for exactly true', () => {
    expect(isUpgradeTrial({ [UPGRADE_TRIAL_ENV]: 'true' })).toBe(true)
    for (const v of [undefined, '', 'false', '1', 'TRUE']) expect(isUpgradeTrial({ [UPGRADE_TRIAL_ENV]: v })).toBe(false)
  })
})

describe('what the host service had stopped everything for', () => {
  it('is read as it was written, and anything else as nothing', () => {
    const its = { until: '2026-10-14T09:05:00.000Z', by: 'the upgrade of Home server' }
    expect(parseStoppedFor({ [STOPPED_FOR_ENV]: stoppedForText(its) })).toEqual(its)
    for (const v of [undefined, '', 'the upgrade', '2026-10-14T09:05:00.000Z']) expect(parseStoppedFor({ [STOPPED_FOR_ENV]: v })).toBeNull()
  })
})
