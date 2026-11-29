/**
 * hq's upload folders as hq's relay is given them, and the one way a file in them is opened: by an upload path core's
 * `isUploadPath` accepts, at the place hq writes it, with no symbolic link anywhere on the way and no hard link to it.
 * The root is where they sit at the same paths as in hq's storage: `tasks/`, `agents/`, `people/`, `teams/` and
 * `org/images/`, each mounted read-only on its own in a compose set (`host/src/compose/relayStorage.ts`), never hq's
 * storage whole, which holds more (logs, models, caches, skill sources). Nothing outside the upload patterns is reached.
 */
import { isUploadPath } from '@agenthix/core'
import { openWithin, realFolder, type OpenedFile } from '../hqFiles/openWithin'

export type UploadFolder = { readonly root: string }

/** The folder named by `HQ_UPLOADS_ROOT`, by its real path; or, in plain words, why uploads are not served. */
export function openUploadFolder(raw: string | undefined): { ok: true; folder: UploadFolder } | { ok: false; problem: string } {
  const given = raw?.trim()
  if (!given) {
    return { ok: false, problem: "HQ_UPLOADS_ROOT is not set: this relay does not serve HQ's uploads (task attachments and pictures). Mount hq's upload folders (tasks/, agents/, people/, teams/, org/images/) read-only below one folder and name it there." }
  }
  const root = realFolder(given)
  if (root) return { ok: true, folder: { root } }
  return { ok: false, problem: `HQ_UPLOADS_ROOT (${given}) is not a folder this relay can read: it does not serve HQ's uploads. Mount hq's upload folders (tasks/, agents/, people/, teams/, org/images/) read-only below it.` }
}

/** Where hq keeps an upload under its storage folder: task attachments under `tasks/`, every other path as it reads. */
export function uploadSegments(uploadPath: string): string[] | null {
  if (!isUploadPath(uploadPath)) return null
  const segments = uploadPath.slice(1).split('/')
  return segments[0] === 'files' && segments[1] === 'task' ? ['tasks', ...segments.slice(2)] : segments
}

export type OpenedUpload = OpenedFile

/** Opens an upload for reading, or null when it is not there or not reachable without a link (`openWithin`). */
export async function openUpload(folder: UploadFolder, uploadPath: string): Promise<OpenedUpload | null> {
  const segments = uploadSegments(uploadPath)
  return segments ? openWithin(folder.root, segments) : null
}
