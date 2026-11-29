/**
 * The comments on an image's area that a turn's messages carried, and the picture of each area, cut by the file's
 * site (the unit's comments spec, *the part and re-finding it*, section 1; security rules 2, 10 and 15). What a turn
 * gives its model of them is `conversations/coordinator/turnPictures.ts`; this is where they come from.
 *
 * - **Only the messages this turn answers**, read through its part (the ids the turn was given), and only their
 *   copies of comments on an image's area. A place's image is cut by its site; an artefact's image is kept by hq, not
 *   a site, and is listed with no picture, so the turn says none was available. An attachment's comment names no
 *   file name to tell an image by, and is not listed.
 * - **Access is asked again for every picture** before the site is asked anything: every reader of the part the
 *   turn answers in must be able to access the file's place now (`seesPlaces`). Without the part, no picture.
 * - **The site's answer is untrusted**: only a PNG or JPEG within the size allowed, and turnPictures checks its bytes
 *   again. The picture is held only in the turn's messages; nothing of it is stored or logged.
 */
import {
  CUT_PICTURE_LIMITS, CUT_PICTURE_MIMES, FILE_CUT_PICTURE_METHOD, isPlaceTarget, placeOfLocation,
  type FileCutPictureResult, type PlaceFileRef,
} from '@agenthix/core'
import { prisma } from 'wasp/server'
import { openJson } from '../conversations/sealing'
import type { CommentArea } from '../conversations/coordinator/turnPictures'
import type { PartFilter } from '../conversations/members/parts'
import { siteChannelRegistry } from '../sites/channel'
import { siteFor } from '../files/openFileDeps'
import { copiesOfBody, type CommentCopy } from './copies'

/** How long hq waits for one picture: the site's own limit, and the way there and back. */
export const AREA_PICTURE_TIMEOUT_MS = CUT_PICTURE_LIMITS.timeMs + 4000

const IMAGE_NAME = /\.(png|jpe?g|gif|webp)$/i
/** The base64 of the largest picture a site may give. */
const DATA_MAX = Math.ceil(CUT_PICTURE_LIMITS.pictureBytes / 3) * 4

export type AreaPictureDeps = {
  /** The sealed bodies of these messages of this conversation, people's words only. */
  bodies(conversationId: string, ids: readonly string[]): Promise<string[]>
  ask(file: PlaceFileRef, area: [number, number, number, number]): Promise<FileCutPictureResult>
}

const storeDeps: AreaPictureDeps = {
  async bodies(conversationId, ids) {
    const rows = await prisma.conversationMessage.findMany({
      where: { id: { in: [...ids] }, conversationId, role: 'PERSON', kind: 'TEXT' }, select: { body: true }, orderBy: { seq: 'asc' },
    })
    return rows.map(r => r.body)
  },
  async ask(file, area) {
    return siteChannelRegistry.request(await siteFor(file), FILE_CUT_PICTURE_METHOD, { file, area }, AREA_PICTURE_TIMEOUT_MS)
  },
}

type AreaCopy = CommentCopy & { part: { kind: 'area'; area: [number, number, number, number] } }

/** A copy on an area of an image file with a name: a PDF's page area is not an image, and has no picture. */
function isImageArea(c: CommentCopy): c is AreaCopy {
  return c.part.kind === 'area' && !('page' in c.part && c.part.page) && 'path' in c.file && IMAGE_NAME.test(c.file.path)
}

/** The site's answer as a picture, or null for anything but a PNG or JPEG within the size allowed. */
export function pictureOf(answer: FileCutPictureResult): { mediaType: string; data: Uint8Array; fingerprint: string } | null {
  if (!answer || typeof answer !== 'object' || answer.ok !== true) return null
  if (!(CUT_PICTURE_MIMES as readonly string[]).includes(answer.mediaType)) return null
  if (typeof answer.data !== 'string' || answer.data.length === 0 || answer.data.length > DATA_MAX) return null
  const data = new Uint8Array(Buffer.from(answer.data, 'base64'))
  if (data.length === 0 || data.length > CUT_PICTURE_LIMITS.pictureBytes) return null
  return { mediaType: answer.mediaType, data, fingerprint: typeof answer.fingerprint === 'string' ? answer.fingerprint : '' }
}

/**
 * The comments on an image's area that these messages carried, each once, in the order they were sent, each with
 * the step that cuts its picture. `part` is the part the turn answers in; without it, every cut answers none.
 */
export async function commentAreasOf(
  conversationId: string,
  inputIds: readonly string[],
  part: Pick<PartFilter, 'seesPlaces'> | undefined,
  deps: AreaPictureDeps = storeDeps,
): Promise<CommentArea[]> {
  if (inputIds.length === 0) return []
  const seen = new Set<string>()
  const areas: CommentArea[] = []
  for (const sealed of await deps.bodies(conversationId, inputIds)) {
    for (const copy of copiesOfBody(openJson<{ commentCopies?: unknown }>(sealed))) {
      if (seen.has(copy.id) || !isImageArea(copy)) continue
      seen.add(copy.id)
      areas.push({ commentId: copy.id, cut: () => cutOf(copy, part, deps) })
    }
  }
  return areas
}

async function cutOf(copy: AreaCopy, part: Pick<PartFilter, 'seesPlaces'> | undefined, deps: AreaPictureDeps) {
  if (!isPlaceTarget(copy.file)) return null
  // The place is the file's own, from its location: asked of every reader now, never trusted from when it was sent.
  if (!part || !(await part.seesPlaces([placeOfLocation(copy.file.loc)]))) return null
  const file: PlaceFileRef = { space: 'place', loc: copy.file.loc, path: copy.file.path }
  const got = pictureOf(await deps.ask(file, copy.part.area))
  if (!got) return null
  return { image: { mediaType: got.mediaType, data: got.data }, changed: copy.fingerprint !== null && got.fingerprint !== copy.fingerprint }
}
