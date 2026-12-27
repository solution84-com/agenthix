/**
 * An upload for a publish a tool call is too small to carry: the connection starts one for a place, sends its files
 * one per request with the token it was given, and then publishes naming it. The agent never needs its connection's
 * own token, which it may not be able to see. The token lasts an hour and works for this upload alone; each request
 * checks the connection and its person again, so neither a revoked connection nor a person who has left can go on.
 */
import { randomBytes } from 'node:crypto'
import { HttpError, prisma } from 'wasp/server'
import {
  COPY_IN_MAX_FILE_BYTES, COPY_IN_MAX_FILES, COPY_IN_MAX_TOTAL_BYTES, copyInPathProblem, isConversationItemPath, makeArtefactId,
} from '@agenthix/core'
import { connectionGrantById } from '../connections/connectionAuth'
import type { ConnectionGrant } from '../server/controlplane/types'
import { getSitePublicUrl } from '../server/siteConfig'
import { hashCredential } from '../sites/credentials'
import {
  ConversationStoreError, listConversationItemFiles, readConversationFile, writeConversationFile, type ConversationItem,
} from '../storage/conversationStore'
import { grantMayWrite } from './grants'
import { holderOf, ownerOfHolder, type ArtefactOwner } from './holder'
import type { PublishedFile } from './publish'

export const ARTEFACT_UPLOAD_PATH = '/api/artefacts/upload'
const UPLOAD_LASTS_MS = 60 * 60 * 1000
const TOKEN_PREFIX = 'ahx_up_'
/** Uploads one person may have started in the last hour: enough for real work, and a limit on what is held unpublished. */
const UPLOADS_AT_ONCE = 10

const itemOf = (upload: { id: string; holder: string }): ConversationItem =>
  ({ conversationId: upload.holder, kind: 'artefact', itemId: upload.id })

export async function startUpload(owner: ArtefactOwner, grant: ConnectionGrant, now: Date = new Date()) {
  const recent = await prisma.placeArtefactUpload.count({
    where: { userId: grant.userId, createdAt: { gt: new Date(now.getTime() - UPLOAD_LASTS_MS) } },
  })
  if (recent >= UPLOADS_AT_ONCE) throw new HttpError(409, `There are ${UPLOADS_AT_ONCE} uploads started in the last hour and not published. Publish one, or wait.`)
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`
  const id = makeArtefactId(now, randomBytes(4).toString('hex'))
  await prisma.placeArtefactUpload.create({
    data: { id, holder: holderOf(owner), userId: grant.userId, connectionId: grant.connectionId, tokenHash: hashCredential(token), createdAt: now },
  })
  return { uploadId: id, address: `${getSitePublicUrl()}${ARTEFACT_UPLOAD_PATH}`, token, until: new Date(now.getTime() + UPLOAD_LASTS_MS).toISOString() }
}

const NOT_VALID = 'This upload is not one HQ knows, or its hour is over. Start another with start_artefact_upload.'

/** The upload a request's token is for, its connection and person still allowed to write there. */
export async function uploadOfToken(authorization: unknown, now: Date = new Date()) {
  const token = typeof authorization === 'string' ? /^Bearer (\S+)$/.exec(authorization)?.[1] : undefined
  if (!token?.startsWith(TOKEN_PREFIX)) throw new HttpError(401, NOT_VALID)
  const upload = await prisma.placeArtefactUpload.findUnique({ where: { tokenHash: hashCredential(token) } })
  if (!upload || upload.createdAt.getTime() + UPLOAD_LASTS_MS <= now.getTime()) throw new HttpError(401, NOT_VALID)
  const grant = await connectionGrantById(upload.connectionId, now)
  const owner = ownerOfHolder(upload.holder)
  if (!grant || !owner || !(await grantMayWrite(grant, owner))) throw new HttpError(403, 'The connection that started this upload may no longer publish here.')
  return upload
}

/** Keeps one file of an upload, counted against the caps before it is written. */
export async function keepUploaded(upload: { id: string; holder: string }, path: string | undefined, bytes: Uint8Array): Promise<{ path: string; bytes: number }> {
  if (path === undefined) throw new HttpError(400, 'Say the file\'s path in the artefact: ?path=index.html')
  const problem = copyInPathProblem(path) ?? (isConversationItemPath(path) ? null : 'not a path an artefact can hold')
  if (problem) throw new HttpError(400, `${path.slice(0, 200)}: ${problem}. The file was not kept.`)
  const counted = await prisma.placeArtefactUpload.updateMany({
    where: { id: upload.id, fileCount: { lt: COPY_IN_MAX_FILES }, bytes: { lte: COPY_IN_MAX_TOTAL_BYTES - bytes.length } },
    data: { fileCount: { increment: 1 }, bytes: { increment: bytes.length } },
  })
  if (counted.count === 0) throw new HttpError(413, `An artefact holds at most ${COPY_IN_MAX_FILES} files and ${COPY_IN_MAX_TOTAL_BYTES} bytes in all. The file was not kept.`)
  try {
    await writeConversationFile(itemOf(upload), path, bytes)
  } catch (err) {
    await prisma.placeArtefactUpload.updateMany({ where: { id: upload.id }, data: { fileCount: { decrement: 1 }, bytes: { decrement: bytes.length } } })
    if (err instanceof ConversationStoreError && err.code === 'exists') throw new HttpError(409, `${path} was already sent in this upload. To change it, start another upload.`)
    throw err
  }
  return { path, bytes: bytes.length }
}

export const UPLOAD_FILE_MAX_BYTES = COPY_IN_MAX_FILE_BYTES

/** An upload's files for the publish that names it; null when it isn't this connection's for this place. */
export async function filesOfUpload(
  uploadId: string, owner: ArtefactOwner, grant: ConnectionGrant,
): Promise<{ upload: { id: string; holder: string }; files: PublishedFile[] } | null> {
  const upload = await prisma.placeArtefactUpload.findFirst({
    where: { id: uploadId, holder: holderOf(owner), connectionId: grant.connectionId, userId: grant.userId }, select: { id: true, holder: true },
  })
  if (!upload) return null
  const files: PublishedFile[] = []
  for (const path of await listConversationItemFiles(itemOf(upload))) {
    const bytes = await readConversationFile(itemOf(upload), path)
    if (bytes) files.push({ path, bytes })
  }
  return { upload, files }
}
