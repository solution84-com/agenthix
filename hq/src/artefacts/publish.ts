/**
 * `artefact_show`: publishing a working copy (artefacts spec section 4, adr-0201).
 *
 * 1. The site reads the run's working copy through its open-folder walk and answers a manifest of every file with its
 *    SHA-256, and the bytes only of files whose path and hash hq does not already hold (copying by content hash).
 * 2. hq checks the answer whole: every path a plain path inside an item, every byte it was sent matching the manifest,
 *    nothing it was not asked for, the entry among the files, the caps held.
 * 3. hq writes the whole set new under a fresh content id: changed files from the site's bytes, the rest from the
 *    last publish, each checked against its recorded hash.
 * 4. One conditional write points the record at the new set (only if no other publish moved it meanwhile), and the
 *    previous set is removed. A failure anywhere before that write removes what was written and leaves the previous
 *    publish untouched: the published folder is exactly the working copy at the moment of the call, or what it was.
 */
import {
  artefactContentId, copyInListRefusal, copyInPathProblem, isConversationItemPath,
  type ArtefactFile, type ArtefactToolResult, type BundleFrame,
} from '@agenthix/core'
import { contentItem, readPublished, sha256Hex, type ContentStore } from './content'

export class PublishRefused extends Error {
  constructor(message: string, readonly code: 'refused' | 'conflict' | 'unavailable' | 'not_found' = 'refused') {
    super(message)
  }
}

export type PublishRow = {
  id: string
  conversationId: string
  entry: string
  contentId: string | null
  files: ArtefactFile[]
}

export type PublishDeps = {
  collect(known: { path: string; sha256: string }[]): Promise<BundleFrame[]>
  store: ContentStore
  randomHex(): string
  /** Points the record at the new set if it still names `fromContentId`; false when another publish moved it. */
  commit(next: { contentId: string; files: ArtefactFile[] }, fromContentId: string | null): Promise<boolean>
}

const NOTHING = 'Nothing was published.'

type Checked = { manifest: ArtefactFile[]; sent: Map<string, Uint8Array> }

/**
 * The rules every published set follows, whoever sends it: at least one file, the caps, each path plain and there
 * once, and the file it opens on among them. `whole` names the set in a refusal ("The working folder").
 */
export function checkManifest(manifest: readonly ArtefactFile[], entry: string, whole: string): Map<string, ArtefactFile> {
  if (manifest.length === 0) throw new PublishRefused(`${whole} is empty. ${NOTHING}`)
  const refusal = copyInListRefusal(manifest.map(f => ({ path: f.path, size: f.size })))
  if (refusal) throw new PublishRefused(`${refusal.entry ? `${refusal.entry}: ` : ''}${refusal.detail}. ${NOTHING}`)
  const byPath = new Map<string, ArtefactFile>()
  for (const f of manifest) {
    if (copyInPathProblem(f.path) || !isConversationItemPath(f.path) || byPath.has(f.path)) {
      throw new PublishRefused(`${f.path}: not a path an artefact can hold. ${NOTHING}`)
    }
    byPath.set(f.path, f)
  }
  if (!byPath.has(entry)) throw new PublishRefused(`${whole} has no ${entry}, the file it opens on. ${NOTHING}`)
  return byPath
}

/** The site's answer, checked whole against what hq asked for and the rules a publish follows. */
export function checkCollected(frames: BundleFrame[], row: PublishRow): Checked {
  const [first] = frames
  if (first?.header.t === 'refused') {
    const h = first.header
    if (h.code === 'run_not_here') throw new PublishRefused(`This run's working folder is not on its site any more. ${NOTHING}`, 'unavailable')
    if (h.code === 'missing') throw new PublishRefused(`There is no working folder for this artefact in this run: call artefact_open first. ${NOTHING}`)
    throw new PublishRefused(`${h.refusal?.entry ? `${h.refusal.entry}: ` : ''}${h.detail}. ${NOTHING}`)
  }
  if (first?.header.t !== 'manifest' || frames[frames.length - 1].header.t !== 'end') throw new PublishRefused(`The site's answer was not whole. ${NOTHING}`, 'unavailable')
  const manifest = first.header.files
  const byPath = checkManifest(manifest, row.entry, 'The working folder')

  const known = new Map(row.contentId ? row.files.map(f => [f.path, f.sha256]) : [])
  const sent = new Map<string, Uint8Array>()
  for (const frame of frames.slice(1, -1)) {
    if (frame.header.t !== 'file') throw new PublishRefused(`The site's answer was not whole. ${NOTHING}`, 'unavailable')
    const want = byPath.get(frame.header.path)
    if (!want || sent.has(want.path) || known.get(want.path) === want.sha256
      || frame.body.length !== want.size || sha256Hex(frame.body) !== want.sha256) {
      throw new PublishRefused(`The site sent ${frame.header.path} other than it said. ${NOTHING}`, 'unavailable')
    }
    sent.set(want.path, frame.body)
  }
  for (const f of manifest) {
    if (known.get(f.path) !== f.sha256 && !sent.has(f.path)) throw new PublishRefused(`The site did not send ${f.path}. ${NOTHING}`, 'unavailable')
  }
  return { manifest: [...manifest].sort((a, b) => a.path.localeCompare(b.path)), sent }
}

export async function publishArtefact(current: PublishRow, deps: PublishDeps): Promise<ArtefactToolResult['artefact_show']> {
  const row: PublishRow = { ...current, files: [...current.files] }
  const known = row.contentId ? row.files.map(f => ({ path: f.path, sha256: f.sha256 })) : []
  const { manifest, sent } = checkCollected(await deps.collect(known), row)

  const previous = row.contentId ? new Map(row.files.map(f => [f.path, f])) : new Map<string, ArtefactFile>()
  const kept = manifest.filter(f => !sent.has(f.path))
  const old = kept.length > 0 && row.contentId ? await readPublished(deps.store, row.conversationId, row.contentId, kept) : []
  if (!old) throw new PublishRefused(`Files published before are missing from HQ's store. ${NOTHING}`, 'unavailable')
  const oldBytes = new Map(old.map(f => [f.path, f.bytes]))

  await publishSet({
    id: row.id, holder: row.conversationId, previous: row.contentId, files: manifest, store: deps.store, randomHex: deps.randomHex,
    bytesOf: path => sent.get(path) ?? (oldBytes.get(path) as Uint8Array),
    commit: next => deps.commit(next, row.contentId),
    movedMeanwhile: `It was published at the same moment by another call; call artefact_show again. ${NOTHING}`,
  })

  const removed = [...previous.keys()].filter(p => !manifest.some(f => f.path === p)).length
  return { id: row.id, files: manifest.length, changed: sent.size, removed, first: row.contentId === null }
}

/**
 * Writes a checked set whole, new, under a fresh content id, points the record at it (`commit`) and removes the set it
 * replaced. A failure before the record moved removes what was written and leaves the last publish as it was.
 */
export async function publishSet(p: {
  id: string
  /** The folder of the store its sets are in: a conversation's id, or a place's (placeArtefacts/holder.ts). */
  holder: string
  previous: string | null
  files: ArtefactFile[]
  bytesOf(path: string): Uint8Array
  store: ContentStore
  randomHex(): string
  commit(next: { contentId: string; files: ArtefactFile[] }): Promise<boolean>
  movedMeanwhile: string
}): Promise<string> {
  const contentId = artefactContentId(p.id, p.randomHex())
  const item = contentItem(p.holder, contentId)
  try {
    for (const f of p.files) await p.store.write(item, f.path, p.bytesOf(f.path))
    if (!(await p.commit({ contentId, files: p.files }))) throw new PublishRefused(p.movedMeanwhile, 'conflict')
  } catch (err) {
    await p.store.remove(item).catch(() => {})
    throw err
  }
  if (p.previous) await p.store.remove(contentItem(p.holder, p.previous)).catch(() => {})
  return contentId
}
