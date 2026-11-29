/**
 * What a comment's file is now (the unit's comments spec, *the part and re-finding it*, section 2; the record file's
 * fingerprint): asked of its holder, never of the browser. A place's file is asked of its site (`file.about`, whose
 * fingerprint a site from 1.3 gives); an artefact's file is its published record's (the SHA-256 the record keeps); an
 * attachment never changes. hq does not open the file to find a part: that is the view's, from the stored part.
 */
import { prisma } from 'wasp/server'
import { fingerprintOfHex, isArtefactTarget, isPlaceTarget, type CommentTarget, type SiteFileRef } from '@agenthix/core'
import { OpenRefused } from '../files/openFile'
import { aboutOnSite, siteFor } from '../files/openFileDeps'
import { filesOf } from '../artefacts/content'

/**
 * `ready`: the file is there, with its fingerprint (null from a site that gives none) and version. `missing`: the
 * holder says it is gone (an artefact in Recently deleted included). `unreachable`: its site did not answer.
 */
export type FileNow =
  | { state: 'ready'; fingerprint: string | null; version: string | null }
  | { state: 'missing' }
  | { state: 'unreachable' }

export interface FileStateDeps {
  aboutPlaceFile(ref: SiteFileRef): Promise<FileNow>
  artefactFile(artefactId: string, path: string): Promise<FileNow>
  attachmentFile(attachmentId: string): Promise<FileNow>
}

export function fileNow(target: CommentTarget, deps: FileStateDeps): Promise<FileNow> {
  if (isPlaceTarget(target)) return deps.aboutPlaceFile({ space: 'place', loc: target.loc, path: target.path })
  if (isArtefactTarget(target)) return deps.artefactFile(target.artefact, target.path)
  return deps.attachmentFile(target.attachment)
}

/** The site's facts for a place's file: missing when it says so, unreachable when it cannot be asked. */
async function aboutPlaceFile(ref: SiteFileRef): Promise<FileNow> {
  try {
    const siteId = await siteFor(ref)
    const about = await aboutOnSite(siteId, ref)
    if (!about.ok) return about.refusal === 'not-found' || about.refusal === 'not-a-file' ? { state: 'missing' } : { state: 'unreachable' }
    return { state: 'ready', fingerprint: about.fingerprint ?? null, version: about.version }
  } catch (err) {
    if (err instanceof OpenRefused) return err.state === 'not-found' ? { state: 'missing' } : { state: 'unreachable' }
    return { state: 'unreachable' }
  }
}

async function artefactFile(artefactId: string, path: string): Promise<FileNow> {
  const row = await prisma.conversationArtefact.findUnique({ where: { id: artefactId }, select: { files: true, contentId: true, deletedAt: true, removedAt: true } })
  if (!row || !row.contentId || row.deletedAt || row.removedAt) return { state: 'missing' }
  const file = filesOf(row.files).find(f => f.path === path)
  return file ? { state: 'ready', fingerprint: fingerprintOfHex(file.sha256), version: null } : { state: 'missing' }
}

async function attachmentFile(attachmentId: string): Promise<FileNow> {
  const row = await prisma.conversationAttachment.findUnique({ where: { id: attachmentId }, select: { fingerprint: true, deletedAt: true, removedAt: true } })
  if (!row || row.deletedAt || row.removedAt) return { state: 'missing' }
  return { state: 'ready', fingerprint: /^[0-9a-f]{64}$/.test(row.fingerprint) ? fingerprintOfHex(row.fingerprint) : null, version: null }
}

export const fileStateDeps: FileStateDeps = { aboutPlaceFile, artefactFile, attachmentFile }

/** How the list reads a comment's file against where it was pinned. */
export function stateAgainst(now: FileNow, pinned: { fileFingerprint: string | null; fileVersion: string | null }): 'same' | 'changed' | 'missing' | 'unknown' {
  if (now.state === 'missing') return 'missing'
  if (now.state === 'unreachable') return 'unknown'
  if (pinned.fileFingerprint && now.fingerprint) return pinned.fileFingerprint === now.fingerprint ? 'same' : 'changed'
  if (pinned.fileVersion && now.version) return pinned.fileVersion === now.version ? 'same' : 'changed'
  return 'unknown'
}
