/** What a project says while its runs wait for its files to move, or for its site to be changed: since when, and what happens to them. */
import { describe, expect, it } from 'vitest'
import { lockWords, siteChangeWords, unreachedWords, waitWords } from '../waitWords'

const SINCE = '2026-11-07T14:02:00.000Z'
const after = (minutes: number) => new Date(Date.parse(SINCE) + minutes * 60_000)

describe('a project locked while its files move @SC-2679', () => {
  it('says since when, about how long, and that its runs start by themselves', () => {
    expect(lockWords('Storefront', { since: SINCE }, after(3), 'UTC')).toBe(
      "Storefront is locked since 14:02 while its files move to another machine. This usually takes a few minutes. Meanwhile its files can't be opened. Tasks wait, and start by themselves afterwards. If you ask for work in a conversation, ask again afterwards.")
  })

  it("gives the time in the reader's zone, with the day once it is another one", () => {
    expect(lockWords('Storefront', { since: SINCE }, after(3), 'Asia/Tokyo')).toContain('since 23:02 while')
    expect(lockWords('Storefront', { since: SINCE }, after(120), 'Asia/Tokyo')).toContain('since Sat 7 Nov at 23:02 while')
  })

  it('no longer says how long it usually takes once it has taken ten minutes', () => {
    expect(lockWords('Storefront', { since: SINCE }, after(9), 'UTC')).toContain('usually')
    expect(lockWords('Storefront', { since: SINCE }, after(10), 'UTC')).not.toContain('usually')
  })

  it('names the machines only where they are given', () => {
    expect(lockWords('Storefront', { since: SINCE, from: 'office-1', to: 'office-2' }, after(3), 'UTC')).toMatch(/They move from office-1 to office-2\.$/)
  })

  it('before it begins, says until when the agents at work have', () => {
    expect(lockWords('Storefront', { until: SINCE }, after(-5), 'UTC')).toBe(
      "Storefront's files are about to move to another machine. New tasks wait, and start by themselves afterwards. Agents at work have until 14:02, then they are stopped. Their tasks start again by themselves; in a conversation, ask again.")
  })
})

describe('a site being changed', () => {
  it('says what is done to it and since when, never as scheduled, nor how long it takes', () => {
    expect(siteChangeWords('Home', { kind: 'upgrade', since: SINCE }, after(5), 'UTC')).toBe(
      'Runs are paused since 14:02 while Home is being upgraded. Tasks start by themselves afterwards. If you ask for work in a conversation, ask again afterwards.')
    expect(siteChangeWords('Home', { kind: 'restore', since: SINCE }, after(5), 'UTC')).toBe(
      'Runs are paused since 14:02 while Home is going back to an earlier backup. Tasks start by themselves afterwards. If you ask for work in a conversation, ask again afterwards.')
  })

  it('once it takes long, says it is not finished, and who sees how it goes', () => {
    const words = siteChangeWords('Home', { kind: 'upgrade', since: SINCE }, after(30), 'UTC')
    expect(words).toContain("while Home is being upgraded. It isn't finished yet.")
    expect(words).toContain('Fleet Console')
  })
})

describe('what a place waits for', () => {
  const project = (executionSite: object) => ({ name: 'Storefront', executionSite: { label: 'Home', ...executionSite } })
  const change = { kind: 'upgrade' as const, since: SINCE }

  it('is its lock before a change to its site, and neither beside files that cannot be reached', () => {
    expect(waitWords(project({ lock: { since: SINCE }, change }))?.(after(3))).toContain('Storefront is locked')
    expect(waitWords(project({ change }))?.(after(3))).toContain('Home is being upgraded')
    expect(waitWords(project({ filesAway: { since: SINCE }, lock: { since: SINCE } }))).toBeNull()
    expect(waitWords(project({}))).toBeNull()
    expect(waitWords({ name: 'Yours', executionSite: null })).toBeNull()
  })

  it('leaves its files read as ever until the lock begins', () => {
    expect(waitWords(project({ lock: { until: SINCE } }))).not.toBeNull()
    expect(unreachedWords(project({ lock: { until: SINCE } }))).toBeNull()
    expect(unreachedWords(project({ lock: { since: SINCE } }))).not.toBeNull()
  })
})
