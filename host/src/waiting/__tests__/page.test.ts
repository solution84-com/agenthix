import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it } from 'vitest'
import { parseWaiting, waitingPage, waitingServer, type Waiting } from '../page'

const since = '2026-10-14T09:05:00.000Z'
const text = (w: Omit<Waiting, 'since'>) => waitingPage({ since, ...w }).replace(/<script>.*<\/script>|<style>.*<\/style>/gs, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')

describe('the waiting page @SC-2677', () => {
  it('says what happens now, and that HQ opens by itself', () => {
    expect(text({ why: 'upgrade', doing: 'check' })).toContain("Closed since 09:05 UTC . It was backed up first. Now: checking that the new version works It opens by itself when it's ready.")
    expect(text({ why: 'upgrade', doing: 'start' })).toContain("The upgrade didn't work")
    expect(text({ why: 'upgrade', doing: 'backup' })).not.toContain('It was backed up')
    expect(text({ why: 'restore', doing: 'change' })).toContain('HQ is going back to an earlier backup')
    expect(text({ why: 'restore', doing: 'back' })).toContain("The restore didn't work HQ is going back to how it was at 09:05 UTC")
  })

  it('says of files that could not be put back that they are damaged, and only of those', () => {
    const again = { againAt: '2026-10-14T10:05:00.000Z' }
    expect(text({ why: 'upgrade', doing: 'stuck', damaged: true, ...again })).toMatch(/couldn't be put back.*damaged files.*tries again at 10:05 UTC/)
    expect(text({ why: 'upgrade', doing: 'stuck', ...again })).not.toMatch(/damaged|didn't work/)
  })

  it('takes nothing it does not know', () => {
    const its: Waiting = { why: 'upgrade', since, doing: 'change' }
    expect(parseWaiting(JSON.stringify(its))).toEqual(its)
    for (const v of [undefined, 'null', '{}', JSON.stringify({ ...its, doing: '<b>' }), JSON.stringify({ ...its, since: '<b>' })]) expect(parseWaiting(v)).toBeNull()
  })
})

describe('its server @SC-2677', () => {
  let close = () => {}
  afterEach(() => close())

  it('answers a browser with the page and everything else with words, never as HQ would', async () => {
    const server = waitingServer({ why: 'upgrade', since, doing: 'change' })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    close = () => server.close()
    const at = `http://127.0.0.1:${(server.address() as AddressInfo).port}/projects/1`
    const page = await fetch(at, { headers: { accept: 'text/html' } })
    expect([page.status, page.headers.get('x-waiting'), page.headers.get('cache-control')]).toEqual([503, 'change', 'no-store'])
    expect(await page.text()).toContain('HQ is being upgraded')
    const asked = await fetch(at, { method: 'POST', body: '{}' })
    expect([asked.status, await asked.text()]).toEqual([503, 'HQ is closed for now.\n'])
  })
})
