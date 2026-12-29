import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { takeBackup } from '../../backups/take'
import type { Context } from '../../service/context'
import { changeLock, lock, readLock } from '../../lifecycle/lock'
import { tryAgain } from '../../lifecycle/underLock'
import { readSend } from '../record'
import { hqMachines } from './hqMachines'
import { siteAnswersHq, twoMachines, type Two } from './twoMachines'

let two: Two
beforeEach(async () => {
  two = await twoMachines()
  siteAnswersHq(two.fresh, true)
})
afterEach(() => two.cleanup())

/** An upgrade of the site that failed, and could not be put back. */
async function unfinished(ctx: Context = two.old.ctx, target: 'hq' | 'site' = 'site'): Promise<void> {
  const backup = await takeBackup(ctx, 'beforeUpgrade')
  changeLock(ctx, lock(ctx, { why: 'upgrade', target, from: '0.2.0', to: '0.2.1' }).id, (l) => { Object.assign(l, { backup, stage: 'changing', problem: 'It failed.', againAt: ctx.now().toISOString() }) })
}

describe('moving away with an upgrade that has not ended @SC-858', () => {
  it('is refused, and says how to end it', async () => {
    await unfinished()
    await two.arm()
    expect(await two.sendNow()).toMatchObject({ ok: false, refusal: { code: 'conflict', message: expect.stringMatching(/^The site is locked since .*, because the upgrade to 0\.2\.1 has not ended.*agenthix status.*Nothing was changed\.$/) } })
    expect(readSend(two.old.ctx.state)).toBeNull()
  })

  it('is refused at its time too, when the upgrade failed after the move was planned', async () => {
    await two.arm()
    expect(await two.sendNow()).toMatchObject({ ok: true })
    await unfinished()
    await two.run()
    expect(readSend(two.old.ctx.state)).toBeNull()
    expect(two.fresh.up.has('agenthix-site')).toBe(false)
    expect(two.old.up.has('agenthix-site')).toBe(true)
  })

  it('goes on once the upgrade is put back', async () => {
    await unfinished()
    siteAnswersHq(two.old, true)
    await tryAgain(two.old.ctx, 'site')
    expect(readLock(two.old.ctx)).toBeNull()
    await two.arm()
    expect(await two.sendNow()).toMatchObject({ ok: true })
  })

  it('is refused for HQ as well', async () => {
    const hq = await hqMachines()
    try {
      const { ctx } = hq.old
      await unfinished(ctx, 'hq')
      await hq.arm()
      expect(await hq.sendNow()).toMatchObject({ ok: false, refusal: { code: 'conflict', message: expect.stringContaining('HQ and its site are locked') } })
      expect(readSend(ctx.state)).toBeNull()
    } finally {
      await hq.cleanup()
    }
  })
})
