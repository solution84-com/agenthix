/**
 * Upload in the file manager (attachments spec section 10; adr-0204; security rules 9 and 10): one file streamed as
 * the body into the folder a person is looking at, of any place they may work in — a task's folder, a place's Files,
 * a workspace. hq checks they may work there (`assertLocationAccess(…, 'work')`) and the name and size, then the site
 * writes it with its checked write, because agents can write these folders; a taken name gets a number, never an
 * overwrite. Any file type, up to 10 MB. Several files dropped at once are several requests: one failing stops none of
 * the others.
 *
 * `POST PLACE_UPLOAD_PATH?ownerType=…&ownerId=…[&workspaceId=…|&taskId=…]&folder=…&name=…`
 */
import type { Request, Response } from 'express'
import { HttpError } from 'wasp/server'
import {
  LocationFileError, PLACE_UPLOAD_MAX_BYTES, copyInPathProblem, placeFileNameProblem, type LocationRef,
  type PlaceUploadResult,
} from '@agenthix/core'
import { answerUpload, queryText } from '../server/files/uploadRoutes'
import { assertLocationAccess } from './locationAccess'
import { uploadFileOnSite } from './placeUpload'
import { SiteUnreachableError } from './workspaceStore'

const NOTHING = 'Nothing was uploaded.'
export const UPLOAD_TOO_LARGE = `A file can be up to ${PLACE_UPLOAD_MAX_BYTES / (1024 * 1024)} MB. ${NOTHING}`

export type PlaceUploadInput = {
  ownerType?: string; ownerId?: string; workspaceId?: string; taskId?: string; folder?: string; name?: string; bytes: Buffer
}

export interface PlaceUploadDeps {
  mayWork(loc: LocationRef, userId: string): Promise<void>
  write(loc: LocationRef, folder: string, name: string, bytes: Buffer): Promise<PlaceUploadResult>
}

export async function uploadIntoPlaceWith(input: PlaceUploadInput, userId: string, deps: PlaceUploadDeps): Promise<PlaceUploadResult> {
  if ((input.ownerType !== 'project' && input.ownerType !== 'user') || !input.ownerId) throw new HttpError(400, `Pick a folder to upload into. ${NOTHING}`)
  if (input.workspaceId && input.taskId) throw new HttpError(400, `A folder is in a task or a workspace, not both. ${NOTHING}`)
  const loc: LocationRef = { ownerType: input.ownerType, ownerId: input.ownerId, workspaceId: input.workspaceId || null, taskId: input.taskId || null }
  const folder = (input.folder ?? '').replace(/\/$/, '')
  if (folder !== '' && copyInPathProblem(folder)) throw new HttpError(400, `That folder can't be uploaded into. ${NOTHING}`)
  const nameProblem = placeFileNameProblem(input.name)
  if (nameProblem) throw new HttpError(400, `${nameProblem}. ${NOTHING}`)
  if (input.bytes.length > PLACE_UPLOAD_MAX_BYTES) throw new HttpError(413, UPLOAD_TOO_LARGE)
  await deps.mayWork(loc, userId)
  try {
    return await deps.write(loc, folder, input.name as string, input.bytes)
  } catch (err) {
    if (err instanceof HttpError) throw err
    if (err instanceof SiteUnreachableError) throw new HttpError(503, `${err.message} ${NOTHING}`)
    if (err instanceof LocationFileError) {
      const why = err.code === 'refused' || err.code === 'not_a_directory'
        ? "Something in the folder's path is not a plain folder, so HQ left it alone."
        : err.code === 'too_large' ? UPLOAD_TOO_LARGE
          : err.code === 'not_found' ? "The place's files aren't on its Execution Site." : "The place's Execution Site couldn't write it."
      throw new HttpError(409, why.endsWith(NOTHING) ? why : `${why} ${NOTHING}`)
    }
    throw err
  }
}

export const placeUploadDeps: PlaceUploadDeps = {
  mayWork: (loc, userId) => assertLocationAccess(loc, userId, 'work'),
  write: uploadFileOnSite,
}

type ApiContext = { user?: { id: string } | null }

export async function uploadIntoPlaceApi(req: Request, res: Response, context: ApiContext): Promise<void> {
  await answerUpload(req, res, context.user?.id, { cap: PLACE_UPLOAD_MAX_BYTES, tooLarge: UPLOAD_TOO_LARGE, nothing: NOTHING },
    (bytes, userId) => uploadIntoPlaceWith({
      ownerType: queryText(req, 'ownerType'), ownerId: queryText(req, 'ownerId'), workspaceId: queryText(req, 'workspaceId'),
      taskId: queryText(req, 'taskId'), folder: queryText(req, 'folder'), name: queryText(req, 'name'), bytes,
    }, userId, placeUploadDeps))
}
