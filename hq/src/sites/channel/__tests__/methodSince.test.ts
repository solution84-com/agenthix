import { describe, expect, it } from 'vitest'
import { ARTEFACT_SITE_METHODS, FILE_QUOTE_PART_METHOD, LOCATION_FILE_METHODS, RUN_STEER_METHOD, SITE_PROTOCOL_VERSION, parseProtocolVersion } from '@agenthix/core'
import { SITE_METHOD_SINCE, methodRefusal } from '../methodSince'
import { SiteChannelRegistry } from '../siteChannelRegistry'
import type { SiteStatusStore } from '../siteStatusStore'

const store: SiteStatusStore = {
  markOnline: async () => {}, markOffline: async () => {}, touch: async () => {}, recordProtocolVersion: async () => {}, markVersionMismatch: async () => {},
}

function socket() {
  return { sent: [] as string[], send(raw: string) { this.sent.push(raw) }, close() {} }
}

describe('a method newer than the version a site speaks', () => {
  it('is refused in words that name both versions', () => {
    expect(methodRefusal(FILE_QUOTE_PART_METHOD, { major: 1, minor: 2 })).toMatch(/speaks site protocol 1\.2, and this needs 1\.3 or later/)
    expect(methodRefusal(ARTEFACT_SITE_METHODS.place, { major: 1, minor: 1 })).toMatch(/needs 1\.2 or later/)
    expect(methodRefusal(LOCATION_FILE_METHODS.uploadFile, { major: 1, minor: 0 })).not.toBeNull()
  })

  it('is sent to a site that speaks its version or a later one', () => {
    expect(methodRefusal(FILE_QUOTE_PART_METHOD, { major: 1, minor: 3 })).toBeNull()
    expect(methodRefusal(ARTEFACT_SITE_METHODS.collect, { major: 1, minor: 3 })).toBeNull()
    expect(methodRefusal(FILE_QUOTE_PART_METHOD, { major: 2, minor: 0 })).toBeNull()
  })

  it('never refuses a method as old as its major', () => {
    expect(methodRefusal('site.describe', { major: 1, minor: 0 })).toBeNull()
  })

  it('lists no method newer than the protocol hq speaks', () => {
    const own = parseProtocolVersion(SITE_PROTOCOL_VERSION)!
    for (const since of Object.values(SITE_METHOD_SINCE)) expect(since.major === own.major && since.minor <= own.minor).toBe(true)
  })

  it('the registry refuses the call before anything is sent to the site', async () => {
    const registry = new SiteChannelRegistry(store)
    const ws = socket()
    await registry.add('s1', ws as never, { major: 1, minor: 2 })
    await expect(registry.request('s1', FILE_QUOTE_PART_METHOD as never, {} as never)).rejects.toMatchObject({
      name: 'ChannelRequestFailed', code: 'unknown_method', message: expect.stringMatching(/Upgrade the site/),
    })
    expect(ws.sent).toEqual([])
  })

  it('never sends a steer to a site older than 1.4, and sends it to one that speaks 1.4', async () => {
    const registry = new SiteChannelRegistry(store)
    const old = socket()
    await registry.add('old', old as never, { major: 1, minor: 3 })
    await expect(registry.request('old', RUN_STEER_METHOD, { runId: 'r', steerId: 's', text: 't', byUserId: 'u' })).rejects.toMatchObject({
      code: 'unknown_method', message: expect.stringMatching(/speaks site protocol 1\.3, and this needs 1\.4 or later/),
    })
    expect(old.sent).toEqual([])
    const current = socket()
    await registry.add('new', current as never, { major: 1, minor: 4 })
    void registry.request('new', RUN_STEER_METHOD, { runId: 'r', steerId: 's', text: 't', byUserId: 'u' }, 50).catch(() => {})
    await Promise.resolve()
    expect(JSON.parse(current.sent[0]!).payload.method).toBe(RUN_STEER_METHOD)
  })

  it('the registry sends the same call to a site that speaks 1.3', async () => {
    const registry = new SiteChannelRegistry(store)
    const ws = socket()
    await registry.add('s1', ws as never, { major: 1, minor: 3 })
    void registry.request('s1', FILE_QUOTE_PART_METHOD as never, {} as never, 50).catch(() => {})
    await Promise.resolve()
    expect(ws.sent).toHaveLength(1)
    expect(JSON.parse(ws.sent[0]!).payload.method).toBe(FILE_QUOTE_PART_METHOD)
  })
})
