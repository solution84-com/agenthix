/** A site upgraded on a machine of its own: HQ, which stays open, hears of it from the site before it stops, and of its end. */
import fs from 'node:fs'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { STOPPED_FOR_ENV, parseStoppedFor, type ScheduledChangeNotice } from '@agenthix/core'
import { ownerHandler } from '../../owner/dispatch'
import { noticesForSite } from '../../scheduled/notices'
import { siteAnswersHq, twoMachines, type Two } from '../../move/__tests__/twoMachines'
import { lock, unlock } from '../lock'
import { noteFiguresRead, noteUnlocked, tellHqLocked } from '../siteTold'

let two: Two
beforeEach(async () => {
  two = await twoMachines()
  siteAnswersHq(two.old, true)
})
afterEach(() => two.cleanup())

const upgrade = () => ownerHandler(two.old.ctx)({ op: 'upgrade', target: 'site', version: '0.2.1' }, () => {}) as Promise<{ ok: boolean }>
const env = () => (JSON.parse(fs.readFileSync(two.old.ctx.state.path('site', 'compose.json'), 'utf8')) as { services: { site: { environment: Record<string, string> } } }).services.site.environment

describe('an upgrade of a site that a person asks for @SC-2632', () => {
  it('waits until the site has passed it on, before it stops the site, and says how it ended', async () => {
    const { ctx } = two.old
    const heard: (ScheduledChangeNotice | undefined)[] = []
    const stop = ctx.docker.stopSite.bind(ctx.docker)
    ctx.docker.stopSite = async (...a) => { heard.push(noticesForSite(ctx).at(-1)); return stop(...a) }
    const sleep = ctx.sleep
    ctx.sleep = async (ms) => { await sleep(ms); noteFiguresRead(ctx) }
    expect(await upgrade()).toMatchObject({ ok: true })
    expect(heard[0]).toMatchObject({ update: 'started', change: { kind: 'upgrade', target: 'site', state: 'running', atOnce: true } })
    expect(noticesForSite(ctx).at(-1)).toMatchObject({ update: 'completed', change: { id: heard[0]!.change.id, state: 'done' } })
    expect(parseStoppedFor({ [STOPPED_FOR_ENV]: env()[STOPPED_FOR_ENV] })).toMatchObject({ by: expect.stringMatching(/^the upgrade of /) })
  })

  it('is told of the end of one that failed, though the next began before the site read it', async () => {
    const { ctx } = two.old
    const of = (why: 'upgrade') => ({ why, target: 'site' as const, from: '0.2.0', to: '0.2.1' })
    const step = <T>(_: string, work: () => Promise<T>) => work()
    for (const went of ['back', 'ahead'] as const) {
      const l = lock(ctx, of('upgrade'))
      await tellHqLocked(ctx, l, step)
      noteUnlocked(ctx, { ...l, went })
      unlock(ctx, l.id)
    }
    expect(noticesForSite(ctx).map(n => n.change.state)).toEqual(['rolledBack', 'done'])
  })
})
