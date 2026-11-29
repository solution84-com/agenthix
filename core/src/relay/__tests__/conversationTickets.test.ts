import { beforeAll, describe, expect, it } from 'vitest'
import { HQ_TOKEN_ISSUER } from '../../protocol/capability.js'
import { readTicketRoute, verifyRelayToken } from '../verifyToken.js'
import { FILE_TICKET_TTL_SECONDS } from '../tokens.js'
import { makeSigner, type TestSigner } from './tokenSigner.js'

const NOW = 1_800_000_000
const nowMs = NOW * 1000
const KEY = 'A'.repeat(80)

const conversationTicket = (over: Record<string, unknown> = {}) => ({
  iss: HQ_TOKEN_ISSUER, aud: 'relay-1', iat: NOW, exp: NOW + FILE_TICKET_TTL_SECONDS, tokenType: 'file-ticket',
  purpose: 'preview', space: 'conversation', conversation: 'c1', kind: 'artefact', item: 'a1', path: 'index.html',
  version: '12:1799999000000', person: 'person-1', relay: 'relay-1', key: KEY, ...over,
})

let hq: TestSigner
let other: TestSigner
beforeAll(async () => {
  hq = await makeSigner('hq-key-1')
  other = await makeSigner('hq-key-1')
})

const atRelay = (token: string, over: object = {}) => verifyRelayToken(token, {
  type: 'file-ticket', keys: hq.keys, audience: 'relay-1', relay: 'relay-1', nowMs, spaces: ['upload', 'conversation'], ...over,
})
const refusal = async (v: ReturnType<typeof atRelay>) => {
  const r = await v
  return r.ok ? 'accepted' : r.refusal
}

describe('a conversation file ticket @SC-2247 @SC-2274', () => {
  it('is accepted at hq\'s relay with only the fields it has', async () => {
    const verdict = await atRelay(await hq.sign(conversationTicket({ extra: 'dropped' })))
    expect(verdict).toMatchObject({ ok: true, claims: { space: 'conversation', conversation: 'c1', kind: 'artefact', item: 'a1', path: 'index.html', key: KEY } })
    expect(verdict.ok && 'extra' in verdict.claims).toBe(false)
  })

  it('may name one item\'s folder', async () => {
    const { path: _path, ...folder } = conversationTicket()
    const verdict = await atRelay(await hq.sign(folder))
    expect(verdict.ok && verdict.claims.space === 'conversation' && verdict.claims.path).toBe(undefined)
    expect(verdict.ok).toBe(true)
  })

  it('is refused by a site, which serves only its own spaces', async () => {
    const token = await hq.sign(conversationTicket({ aud: 'site-1' }))
    expect(await refusal(verifyRelayToken(token, { type: 'file-ticket', keys: hq.keys, audience: 'site-1', nowMs }))).toBe('wrong-space')
  })

  it('is refused when forged, expired or for another relay', async () => {
    expect(await refusal(atRelay(await other.sign(conversationTicket())))).toBe('forged')
    expect(await refusal(atRelay(await hq.sign(conversationTicket()), { nowMs: (NOW + FILE_TICKET_TTL_SECONDS) * 1000 }))).toBe('expired')
    expect(await refusal(atRelay(await hq.sign(conversationTicket({ aud: 'relay-2', relay: 'relay-2' }))))).toBe('wrong-audience')
    expect(await refusal(atRelay(await hq.sign(conversationTicket({ relay: 'relay-2' }))))).toBe('malformed')
  })

  it('is refused naming a path that steps out, an id that is a path, a site, no person or no key', async () => {
    for (const over of [
      { path: '../x' }, { path: '/etc/passwd' }, { path: 'a\\b' }, { path: 'a//b' }, { path: './a' },
      { conversation: '../c' }, { item: 'a/b' }, { kind: 'upload' }, { site: 'site-1' }, { loc: { ownerType: 'project', ownerId: 'p' } },
      { person: null }, { person: '' }, { key: undefined }, { key: 'short' }, { key: `${KEY}=` },
    ]) {
      expect(await refusal(atRelay(await hq.sign(conversationTicket(over)))), JSON.stringify(over)).toBe('malformed')
    }
  })

  it('is routed to the relay itself, never to a site\'s line', async () => {
    expect(readTicketRoute(await other.sign(conversationTicket()))).toEqual({ servedBy: 'relay', person: 'person-1' })
    expect(readTicketRoute(await other.sign(conversationTicket({ person: null })))).toBeNull()
  })
})
