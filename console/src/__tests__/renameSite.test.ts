/** A site's own name, changed on its page: in HQ, on its machine and here, or nowhere. */
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { HostActor, HostRequest, HostResult } from '@agenthix/core'
import { loadOrCreateKeys } from '../state/keys'
import { HqUnavailableError } from '../hq/link'
import { FakeHost } from './fakes'
import { startHarness, type Harness } from './harness'

let h: Harness
let box: FakeHost
let auth: Awaited<ReturnType<Harness['signIn']>>
let refusal: string | null
let silent: boolean
let answering: ReturnType<typeof setInterval>

const rename = (name: unknown) => h.request(`/api/hosts/${box.fingerprint}/site-name`, { method: 'PUT', body: { name }, ...auth })
const renamed = () => h.link.callsOf('site.rename')
const pin = async (host: FakeHost, over: object) => h.ctx.hosts.pin({
  fingerprint: host.fingerprint, hostId: 'h-1', identity: host.keys.identity, machineName: 'box-1', siteName: 'box-1',
  executionSiteId: 'es-1', connectedAt: new Date().toISOString(), connectedBy: 'u-sam', ...over,
})
const online = (on: boolean) => h.link.emit('presence', { hostId: 'h-1', fingerprint: box.fingerprint, online: on, since: new Date().toISOString() })

beforeEach(async () => {
  h = await startHarness({ commandTimeouts: { short: 150 } })
  box = await FakeHost.create()
  refusal = null
  silent = false
  auth = await h.signIn()
  box.consoleIdentity = (await loadOrCreateKeys(h.state)).identity
  h.link.handle('site.rename', ({ name }: { name: string }) => ({ name }))
  await pin(box, {})
  online(true)
  let seen = 0
  answering = setInterval(() => {
    for (const env of h.link.envelopes.slice(seen)) {
      seen++
      void box.open(env).then(async opened => {
        if (!opened.ok) return
        const { requestId, by, request } = opened.message as { requestId: string; by: HostActor; request: HostRequest }
        if (by?.kind !== 'fleetAdmin' || request?.op !== 'site.name' || silent) return
        const result = (refusal ? { ok: false, op: 'site.name', refusal: { code: 'busy', message: refusal } } : { ok: true, op: 'site.name', result: { name: request.name } }) as HostResult
        await h.ctx.commands.receive(await box.seal({ kind: 'result', replyTo: requestId, result }))
      })
    }
  }, 5)
})
afterEach(async () => { clearInterval(answering); await h.close() })

describe('renaming a site @SC-2622', () => {
  it('changes it in HQ, on its machine and here, and is announced', async () => {
    expect(await rename(' Home ')).toMatchObject({ status: 200, json: { siteName: 'Home' } })
    expect(renamed()).toEqual([{ executionSiteId: 'es-1', name: 'Home' }])
    expect(h.ctx.hosts.byFingerprint(box.fingerprint)).toMatchObject({ machineName: 'box-1', siteName: 'Home' })
    expect(h.link.callsOf('activity.record').at(-1)).toMatchObject({ action: 'site.renamed', subject: 'box-1 is now called Home', announce: true })
  })

  it("asks HQ for HQ's own site by no id", async () => {
    await pin(box, { hqMachine: true, executionSiteId: null })
    expect((await rename('Home')).status).toBe(200)
    expect(renamed()).toEqual([{ executionSiteId: null, name: 'Home' }])
  })

  it('gives HQ the old name back when the machine refuses', async () => {
    refusal = 'A backup is running on this machine.'
    expect(await rename('Home')).toMatchObject({ status: 502, json: { error: 'busy', message: refusal } })
    expect(renamed().map(c => c.name)).toEqual(['Home', 'box-1'])
    expect(h.ctx.hosts.byFingerprint(box.fingerprint)?.siteName).toBe('box-1')
  })

  it('says that it is not known when the machine or HQ gave no answer, and the same name again puts both right', async () => {
    silent = true
    expect(await rename('Home')).toMatchObject({ status: 504, json: { error: 'no_answer', message: 'box-1 did not answer in time.' } })
    expect(renamed().map(c => c.name)).toEqual(['Home', 'box-1'])
    silent = false
    // The machine had taken it, and says so with its figures.
    h.ctx.hosts.update(box.fingerprint, { siteName: 'Home' })
    const said = () => h.link.callsOf('activity.record').filter(c => c.action === 'site.renamed')
    expect(said()).toEqual([])
    expect((await rename('Home')).status).toBe(200)
    expect(renamed().at(-1)).toEqual({ executionSiteId: 'es-1', name: 'Home' })
    expect(said()).toMatchObject([{ subject: 'box-1 is now called Home', announce: true }])
    // Once: saved once more, nothing is new.
    expect((await rename('Home')).status).toBe(200)
    expect(said()).toHaveLength(1)
    h.link.handle('site.rename', () => { throw new HqUnavailableError('HQ did not answer in time.') })
    expect(await rename('Lab')).toMatchObject({ status: 504, json: { error: 'no_answer', message: 'HQ did not answer in time.' } })
  })

  it('is refused, with nothing asked, for no name, another site\'s name, no site, and a machine that is not answering', async () => {
    expect((await rename('two\nlines')).status).toBe(400)
    await pin(await FakeHost.create(), { hostId: 'h-2', machineName: 'box-2', siteName: 'Workshop', executionSiteId: 'es-2' })
    expect(await rename('workshop')).toMatchObject({ status: 409, json: { error: 'name_taken', message: 'A site named Workshop is already in the fleet. Choose another name.' } })
    online(false)
    expect(await rename('Home')).toMatchObject({ status: 502, json: { message: expect.stringMatching(/^box-1 is not answering/) } })
    await pin(box, { executionSiteId: null, siteName: '' })
    expect((await rename('Home')).json.message).toBe('That machine carries no site to rename.')
    expect(renamed()).toEqual([])
  })
})
