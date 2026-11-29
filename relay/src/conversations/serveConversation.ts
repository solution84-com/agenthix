/**
 * A conversation's file (adr-0200), answered by hq's relay from hq's conversation store. As for an upload the relay is
 * the ticket's audience and checks it as a site would; unlike an upload, the file is sealed at rest and the ticket
 * carries the key for what it names, sealed so that only this relay opens it (core's `sealed-files`).
 *
 *  1. The ticket verified: signature first, then type, purpose, expiry, audience and relay this relay, space
 *     `conversation` only.
 *  2. Exactly one path: the ticket's own for a one-file ticket, or the one the browser asked under a folder ticket;
 *     a one-file ticket with a path after it, and a folder ticket without one, open nothing.
 *  3. The ticket's key opened with the relay secret, bound to everything the ticket names. A folder ticket's item key
 *     gives the asked file's key; its version is checked against the item's key on disk.
 *  4. The file's name on disk derived from its key, opened with no link on the way (`openWithin`), its first chunk
 *     opened before anything is answered, so a wrong key or another file reads as not found.
 *  5. The answer by the door's rule, then the whole file or one range, unsealed a chunk at a time at the browser's pace.
 */
import type { ServerResponse } from 'node:http'
import path from 'node:path'
import {
  ARTEFACT_PAGE_GUARDED_MAX_BYTES, FILE_TICKET_TOKEN_TYPE, TICKET_PURPOSES, artefactPageCorsOrigin, artefactPagePolicy,
  artefactWrapperDocument, artefactWrapperPolicy, withPageGuard, contentTypeForName, fileVersion, parseByteRange, verifyRelayToken,
  type ConversationFileTicketClaims, type FileServeHead, type JsonWebKeySet, type RelayDoor,
} from '@agenthix/core'
import {
  deriveFileKey, itemFolderVersion, openSealedFile, openTicketKey, sealedDiskName, type SealedReader,
} from '@agenthix/core/sealed-files'
import type { KeySet } from '../keySet'
import { BARE_REFUSAL, bareRefuses } from '../http/door'
import { answerPlain, setFileHeaders, type ServedHead } from '../http/responseHeaders'
import { answerRefusal } from '../http/serveStream'
import { openItemFile, readWrappedItemKey, type ConversationStore } from './conversationStore'

export type ConversationRequest = {
  ticket: string
  /** The path asked for under a folder ticket, decoded and checked by the door; null when none was. */
  subPath: string | null
  door: RelayDoor
  range: string | undefined
  headOnly: boolean
  /** The host the browser asked, which a page's wrapper names in its policy; and the request's `Origin`. */
  host?: string
  origin?: string
}

export type ConversationDeps = {
  store: ConversationStore
  /** `HQ_RELAY_SECRET`: what opens the key a ticket carries. */
  secret: string
  keys: KeySet
  relayId: string
  now: () => number
  carried(bytes: number): void
  /** hq's own origin, the one that may frame a page artefact; absent, a page's files keep the plain answer's policy. */
  appOrigin?: string | null
}

async function verify(ticket: string, deps: ConversationDeps) {
  const check = (keys: JsonWebKeySet) => verifyRelayToken(ticket, {
    type: FILE_TICKET_TOKEN_TYPE, keys, audience: deps.relayId, relay: deps.relayId, nowMs: deps.now(),
    purposes: TICKET_PURPOSES, spaces: ['conversation'],
  })
  let verdict = await check(await deps.keys.current())
  if (!verdict.ok && verdict.refusal === 'unknown-key') {
    const fresh = await deps.keys.refetch()
    if (fresh) verdict = await check(fresh)
  }
  return verdict
}

/** The file key for the one path this request may open, or null when it opens nothing. */
async function fileKeyFor(claims: ConversationFileTicketClaims, req: ConversationRequest, deps: ConversationDeps) {
  const filePath = claims.path ?? req.subPath
  if (!filePath || (claims.path !== undefined && req.subPath !== null)) return null
  const binding = {
    conversation: claims.conversation, kind: claims.kind, item: claims.item, path: claims.path,
    relay: claims.relay, person: claims.person, version: claims.version,
  }
  let scopeKey: Uint8Array
  try {
    scopeKey = await openTicketKey(deps.secret, claims.key, binding)
  } catch {
    return null
  }
  if (claims.path !== undefined) return { filePath, fileKey: scopeKey, folder: false }
  const wrapped = await readWrappedItemKey(deps.store, claims)
  if (!wrapped || (await itemFolderVersion(wrapped)) !== claims.version) return { filePath, fileKey: null, folder: true }
  return { filePath, fileKey: await deriveFileKey(scopeKey, filePath), folder: true }
}

/** Answers the request; resolves once the response is over, however it ended. */
export async function serveConversation(req: ConversationRequest, res: ServerResponse, deps: ConversationDeps): Promise<void> {
  const verdict = await verify(req.ticket, deps).catch(() => null)
  if (!verdict) {
    answerPlain(res, 503, 'The relay could not reach HQ to check this link. Try again in a moment.', { 'Retry-After': '5' })
    return
  }
  if (!verdict.ok) return answerRefusal(res, verdict.refusal === 'expired' ? 'ticket-expired' : 'ticket-invalid')
  const claims = verdict.claims
  if (claims.space !== 'conversation') return answerRefusal(res, 'ticket-invalid')

  // A page artefact opened whole (adr-0202): its folder ticket alone answers the wrapper, then its files as the page.
  const page = claims.kind === 'artefact' && claims.path === undefined && claims.purpose === 'preview'
    && req.door === 'files-address' && !!deps.appOrigin
  if (page && req.subPath === null) return answerWrapper(claims, req, res, deps)

  const target = await fileKeyFor(claims, req, deps)
  if (!target) return answerRefusal(res, 'not-found')
  if (!target.fileKey) return answerRefusal(res, 'changed')
  const fileName = path.posix.basename(target.filePath)
  if (bareRefuses(req.door, claims.purpose, fileName)) return answerPlain(res, 403, BARE_REFUSAL)
  if (res.destroyed) return

  const opened = await openItemFile(deps.store, claims, await sealedDiskName(target.fileKey))
  if (!opened) return answerRefusal(res, 'not-found')
  const { handle, stat } = opened
  try {
    const readAt = async (position: number, length: number) => {
      const buf = Buffer.alloc(length)
      const { bytesRead } = await handle.read(buf, 0, length, position)
      return new Uint8Array(buf.buffer, buf.byteOffset, bytesRead)
    }
    let reader: SealedReader
    try {
      reader = await openSealedFile(target.fileKey, readAt, stat.size)
    } catch {
      return answerRefusal(res, 'not-found')
    }
    if (!target.folder && fileVersion(reader.plainSize, stat.mtimeMs) !== claims.version) return answerRefusal(res, 'changed')
    const range = parseByteRange(req.range, reader.plainSize)
    if (range === 'unsatisfiable') return answerRefusal(res, 'range-not-satisfiable', reader.plainSize)
    const head: FileServeHead = {
      status: range ? 206 : 200, size: reader.plainSize, ...(range ? { range } : {}),
      contentType: contentTypeForName(fileName), purpose: claims.purpose, fileName,
    }
    setFileHeaders(res, head as ServedHead, req.door)
    // An artefact opened whole is a page whose scripts run in the renderer's sandboxed frame (adr-0202): its files are
    // answered with the page policy, which still allows requests to this address alone, in place of `sandbox`.
    if (page) {
      res.setHeader('Content-Security-Policy', artefactPagePolicy(deps.appOrigin as string, req.host))
      // Best effort: asks the browser not to look up names a page's links mention (WebKit and Chromium read it).
      res.setHeader('X-DNS-Prefetch-Control', 'off')
      // The page's frame has an opaque origin: its own fetch, module scripts and fonts ask with `Origin: null`.
      const cors = artefactPageCorsOrigin(req.origin)
      if (cors) res.setHeader('Access-Control-Allow-Origin', cors)
      if (head.contentType.startsWith('text/html')) return answerGuardedPage(res, reader, req.headOnly)
    }
    res.writeHead(head.status)
    const span = range ?? (reader.plainSize > 0 ? { start: 0, end: reader.plainSize - 1 } : null)
    if (req.headOnly || !span || res.destroyed) {
      res.end()
      return
    }
    await pump(res, reader, span, deps.carried)
  } finally {
    await handle.close().catch(() => {})
  }
}

/** The wrapper document, once the ticket's folder is the one on disk (a folder made again refuses it). */
async function answerWrapper(claims: ConversationFileTicketClaims, req: ConversationRequest, res: ServerResponse, deps: ConversationDeps): Promise<void> {
  const wrapped = await readWrappedItemKey(deps.store, claims)
  if (!wrapped || (await itemFolderVersion(wrapped)) !== claims.version) return answerRefusal(res, 'changed')
  const policy = artefactWrapperPolicy({ appOrigin: deps.appOrigin as string, filesHost: req.host ?? '', ticket: req.ticket })
  if (!policy) return answerRefusal(res, 'not-found')
  const body = Buffer.from(artefactWrapperDocument(deps.appOrigin as string), 'utf-8')
  res.setHeader('Content-Security-Policy', policy)
  res.setHeader('X-DNS-Prefetch-Control', 'off')
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Content-Length', String(body.length))
  res.writeHead(200)
  res.end(req.headOnly ? undefined : body)
}

/**
 * An HTML file of a page, whole, with the guard first (pageServing.ts): read and unsealed at once, since the guard
 * changes its length; a range asked for is answered with the whole file, which a browser accepts for a document.
 */
async function answerGuardedPage(res: ServerResponse, reader: SealedReader, headOnly: boolean): Promise<void> {
  if (reader.plainSize > ARTEFACT_PAGE_GUARDED_MAX_BYTES) return answerRefusal(res, 'not-found')
  const chunks: Buffer[] = []
  if (reader.plainSize > 0) for await (const c of reader.read(0, reader.plainSize - 1)) chunks.push(Buffer.from(c.buffer, c.byteOffset, c.byteLength))
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))
  } catch {
    return answerRefusal(res, 'not-found')
  }
  const body = Buffer.from(withPageGuard(text), 'utf-8')
  res.removeHeader('Content-Range')
  res.setHeader('Content-Length', String(body.length))
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.writeHead(200)
  res.end(headOnly ? undefined : body)
}

/**
 * The span's bytes, unsealed a chunk at a time, each written once the browser has taken the last. A chunk that does
 * not open, or a browser gone away, cuts the response: never an end that reads as whole.
 */
async function pump(res: ServerResponse, reader: SealedReader, span: { start: number; end: number }, carried: (n: number) => void): Promise<void> {
  let closed = false
  res.once('close', () => { closed = true })
  try {
    for await (const bytes of reader.read(span.start, span.end)) {
      if (closed || res.destroyed) return
      carried(bytes.length)
      if (!res.write(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength))) {
        await new Promise<void>(resolve => {
          const done = () => { res.off('drain', done); res.off('close', done); resolve() }
          res.on('drain', done)
          res.on('close', done)
        })
      }
    }
  } catch {
    res.destroy()
    return
  }
  if (!closed) await new Promise<void>(resolve => res.end(() => resolve()))
}
