/**
 * The folder an artefact's copy goes in (artefacts spec section 8): every copy, a person's Copy to… and an agent's
 * `artefact_copy`, makes a folder named after the artefact's title, so the files keep their names and relative links.
 * The name is made safe here, once, for hq's dialog and the site's checked write alike.
 */
import { isCopyInName } from '../storage/copyIn.js'

/** The folder's name when a title leaves nothing a folder can carry. */
export const COPY_FOLDER_FALLBACK = 'Artefact'
/** Characters kept of a title: room for a number after it and for a multi-byte name within a part's byte limit. */
const COPY_FOLDER_NAME_MAX = 80
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g

/** A title as a folder name: no slash, backslash or control character, no leading dot, no trailing dot or space,
 *  cut to a length a part may have; never empty. */
export function artefactCopyFolderName(title: string): string {
  const name = Array.from(title.normalize('NFC').replace(CONTROL, ' ').replace(/[\\/]/g, '-').replace(/\s+/g, ' ').trim())
    .slice(0, COPY_FOLDER_NAME_MAX).join('')
    .replace(/^[.\s]+/, '').replace(/[.\s]+$/, '')
  return name && isCopyInName(name) ? name : COPY_FOLDER_FALLBACK
}

/** `Storefront 2.0 Launch (2)`: a taken folder name, numbered after the whole name (a dot in it is no extension). */
export const numberedFolderName = (name: string, n: number): string => (n <= 1 ? name : `${name} (${n})`)
