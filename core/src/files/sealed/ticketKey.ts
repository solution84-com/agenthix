/**
 * The key a conversation file's ticket carries (adr-0200), sealed so that only hq's relay opens it. A ticket travels
 * in a link through the browser, and a JWT's payload is readable by anyone holding it, so the key in it is sealed with
 * AES-256-GCM under a key derived (HKDF-SHA-256, its own label) from the secret hq-server and hq's relay alone share,
 * `HQ_RELAY_SECRET`; the secret itself never keys anything here. The sealed key is bound to everything the ticket says
 * about what it opens (conversation, kind, item, path or folder, relay, person, version), so it opens nothing when
 * lifted into another ticket, and hq's signature over the ticket keeps any of those from being changed.
 *
 * A one-file ticket carries that file's key; a folder ticket the item's key. A sealed key is 80 characters of
 * base64url: the IV, the 32-byte key, the tag.
 */
import type { ConversationFileRef } from '../conversationFiles.js'
import { fromBase64url, hkdf, randomBytes, toBase64url, utf8, type Bytes } from '../../host/crypto/webCrypto.js'
import { GCM_IV_BYTES, SealedFileError, aesKey, concat, gcmOpen, gcmSeal } from './format.js'
import { SEALED_KEY_BYTES } from './keys.js'

const WRAP_INFO = 'agenthix/relay/conversation-ticket-key/v1'
export const SEALED_TICKET_KEY = /^[A-Za-z0-9_-]{80}$/

/** What a ticket's key is bound to: its file or folder, and who it was made for, through which relay, at which version. */
export type TicketKeyBinding = Omit<ConversationFileRef, 'space'> & { relay: string; person: string; version: string }

async function wrappingKey(secret: string, usage: 'encrypt' | 'decrypt') {
  if (secret.length < 32) throw new SealedFileError('The relay secret is too short to seal a ticket key with')
  return aesKey(await hkdf(utf8(secret), new Uint8Array(0), utf8(WRAP_INFO)), usage)
}

function bindingBytes(b: TicketKeyBinding): Bytes {
  return utf8(JSON.stringify([WRAP_INFO, b.conversation, b.kind, b.item, b.path ?? null, b.relay, b.person, b.version]))
}

export async function sealTicketKey(secret: string, key: Bytes, binding: TicketKeyBinding): Promise<string> {
  if (key.length !== SEALED_KEY_BYTES) throw new SealedFileError('A ticket carries a 32-byte key')
  const iv = randomBytes(GCM_IV_BYTES)
  return toBase64url(concat(iv, await gcmSeal(await wrappingKey(secret, 'encrypt'), iv, bindingBytes(binding), key)))
}

/** The key a ticket carries; throws `SealedFileError` when it was not sealed by hq for exactly this binding. */
export async function openTicketKey(secret: string, sealed: string, binding: TicketKeyBinding): Promise<Bytes> {
  const bytes = SEALED_TICKET_KEY.test(sealed) ? fromBase64url(sealed) : null
  if (!bytes) throw new SealedFileError('Not a sealed ticket key')
  const key = await gcmOpen(await wrappingKey(secret, 'decrypt'), bytes.subarray(0, GCM_IV_BYTES), bindingBytes(binding), bytes.subarray(GCM_IV_BYTES))
  if (key.length !== SEALED_KEY_BYTES) throw new SealedFileError('A ticket key of the wrong size')
  return key
}
