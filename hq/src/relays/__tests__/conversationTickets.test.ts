/**
 * A conversation file's ticket (adr-0200; storage spec security rules 7 and 12): signed only for a live record, for
 * hq's relay alone, carrying the key for exactly what it names sealed for that relay, and recorded without it.
 */
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { generateKeyPair, exportJWK, calculateJwkThumbprint, type CryptoKey } from 'jose'
import { FILE_TICKET_TOKEN_TYPE, verifyRelayToken, type ConversationFileRef, type FileTicketInput, type JsonWebKeySet } from '@agenthix/core'
import { openTicketKey } from '@agenthix/core/sealed-files'

const keys = vi.hoisted(() => ({ kid: '', key: null as unknown, jwks: { keys: [] } as { keys: unknown[] } }))
vi.mock('wasp/server', () => ({ prisma: {} }))
vi.mock('../../server/identity/signingKeyService', () => ({
  SIGNING_ALG: 'RS256',
  getSigningKey: async () => ({ kid: keys.kid, key: keys.key }),
}))

import { signFileTicket } from '../relayTokens'
import { createTicketIssuer, fileOpenedEntry, type FileOpenedEntry } from '../fileTickets'
import { ConversationTicketRefused, issueConversationFileTicket, type ConversationTicketDeps } from '../conversationTickets'

beforeAll(async () => {
  const pair = await generateKeyPair('RS256', { extractable: true })
  const jwk = await exportJWK(pair.publicKey)
  keys.kid = await calculateJwkThumbprint(jwk)
  keys.key = pair.privateKey as CryptoKey
  keys.jwks = { keys: [{ kty: jwk.kty, n: jwk.n, e: jwk.e, kid: keys.kid, alg: 'RS256', use: 'sig' }] }
})

const SECRET = 'r'.repeat(48)
const fileKey = new Uint8Array(32).fill(5)
const ref: ConversationFileRef = { space: 'conversation', conversation: 'c1', kind: 'artefact', item: 'a1', path: 'index.html' }

function deps(over: Partial<ConversationTicketDeps> = {}, recorded: FileOpenedEntry[] = []): ConversationTicketDeps {
  return {
    isLive: async () => true,
    conversationExists: async () => true,
    hqRelayId: async () => 'relay-hq',
    secret: () => SECRET,
    scope: async () => ({ key: fileKey.slice(), version: '12:1700000000000' }),
    issue: createTicketIssuer({ sign: signFileTicket, record: async e => { recorded.push(e) } }),
    ...over,
  }
}
const verify = (token: string) => verifyRelayToken(token, {
  type: FILE_TICKET_TOKEN_TYPE, keys: keys.jwks as unknown as JsonWebKeySet, audience: 'relay-hq', relay: 'relay-hq',
  nowMs: Date.now(), spaces: ['conversation'],
})

describe('a conversation file\'s ticket @SC-2247 @SC-2265', () => {
  it('is for hq\'s relay, carries the file\'s key sealed for it, and is recorded without the key', async () => {
    const recorded: FileOpenedEntry[] = []
    const { token } = await issueConversationFileTicket({ ref, person: 'u1', purpose: 'preview' }, deps({}, recorded))
    const verdict = await verify(token)
    if (!verdict.ok || verdict.claims.space !== 'conversation') throw new Error('not accepted')
    const { key, ...claims } = verdict.claims
    expect(claims).toMatchObject({ conversation: 'c1', kind: 'artefact', item: 'a1', path: 'index.html', person: 'u1', relay: 'relay-hq', aud: 'relay-hq' })
    // What the browser can read of the ticket carries no key bytes, only their sealed form.
    expect(token.split('.')[1]).not.toContain(Buffer.from(fileKey).toString('base64url'))
    const opened = await openTicketKey(SECRET, key, { conversation: 'c1', kind: 'artefact', item: 'a1', path: 'index.html', relay: 'relay-hq', person: 'u1', version: '12:1700000000000' })
    expect(Buffer.from(opened).equals(Buffer.from(fileKey))).toBe(true)
    expect(recorded).toEqual([expect.objectContaining({ space: 'conversation', path: 'c1/artefact/a1/index.html', relayId: 'relay-hq', siteId: null })])
    expect(JSON.stringify(recorded)).not.toContain(key)
  })

  it('is not signed without the conversation, without a live record, or without hq\'s relay', async () => {
    const ask = (over: Partial<ConversationTicketDeps>) => issueConversationFileTicket({ ref, person: 'u1', purpose: 'preview' }, deps(over))
    await expect(ask({ conversationExists: async () => false })).rejects.toMatchObject({ reason: 'no-record' })
    await expect(ask({ isLive: async () => false })).rejects.toMatchObject({ reason: 'no-record' })
    await expect(ask({ hqRelayId: async () => null })).rejects.toMatchObject({ reason: 'no-relay' })
    await expect(ask({ secret: () => null })).rejects.toMatchObject({ reason: 'no-relay' })
    await expect(ask({ scope: async () => null })).rejects.toBeInstanceOf(ConversationTicketRefused)
  })

  it('is refused by the signer without its sealed key or naming a way out', async () => {
    const input = { space: 'conversation', conversation: 'c1', kind: 'artefact', item: 'a1', path: 'a.txt', key: 'A'.repeat(80), purpose: 'preview', version: '1:1', person: 'u1', relay: 'relay-hq' } as FileTicketInput
    await expect(signFileTicket({ ...input, key: 'raw' } as FileTicketInput)).rejects.toThrow(/sealed key/)
    await expect(signFileTicket({ ...input, path: '../x' } as FileTicketInput)).rejects.toThrow()
    await expect(signFileTicket({ ...input, person: '' } as FileTicketInput)).rejects.toThrow()
  })

  it('records a folder ticket by its item', () => {
    const { path: _path, ...folder } = ref
    expect(fileOpenedEntry({ ...folder, key: 'A'.repeat(80), purpose: 'preview', version: 'key:ab', person: 'u1', relay: 'r' })).toMatchObject({ space: 'conversation', path: 'c1/artefact/a1' })
  })
})
