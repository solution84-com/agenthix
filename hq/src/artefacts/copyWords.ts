/**
 * What Copy to… says about the folder it makes (artefacts spec section 8): every copy goes in its own folder, named
 * after the artefact's title, inside the folder the person chose.
 */
import { artefactCopyFolderName } from '@agenthix/core'
import { folderWords } from '../conversations/components/FolderChoice'

/** The folder a copy will make: the title as a safe folder name. */
export const copyFolderOf = (title: string): string => artefactCopyFolderName(title)

/** The line before the press: the folder made, and that a taken name is numbered, never merged. */
export const copyFolderLine = (title: string): string =>
  `Its files go in a new folder, “${copyFolderOf(title)}”, made in the folder you choose. If that name is taken the new folder gets a number; nothing is replaced.`

/** Once done: where the new folder is, and, when its name was taken, the number it got. `made` is the folder the server made, from Files. */
export function copiedFolderWords(place: string, title: string, made: string): string {
  const inside = made.replace(/^files(\/|$)/, '')
  const name = inside.split('/').pop() ?? ''
  const where = `Copied to ${place} › ${folderWords(inside)}.`
  const wanted = copyFolderOf(title)
  return name && name !== wanted ? `${where} “${wanted}” was already there, so the folder is “${name}”.` : where
}
