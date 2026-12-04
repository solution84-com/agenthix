import type { MouseEvent } from 'react'
import { getSpaces } from 'wasp/client/operations'
import { YOUR_SPACE_HREF } from './spaceNav'
import { lastSpaceHref, readLastSpace, type SpaceChoice } from './spaceChoices'

/** The rail's Spaces link points at the space last opened, or Your space; a press checks it first (N3). */
export const spacesRailHref = (): string => readLastSpace()?.href ?? YOUR_SPACE_HREF

/** A press that opens in this tab: a modified or middle press is the browser's, to the link's own address. */
const opensHere = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey

/**
 * Pressing Spaces: the space last opened, if the server still lists it to the person (by id, so a changed key is
 * followed), else Your space. A failed check opens Your space. It is checked on the press, not by a standing read on
 * every screen.
 */
export function pressSpaces(e: MouseEvent, go: (href: string) => void): void {
  if (!opensHere(e)) return
  const last = readLastSpace()
  if (!last || last.href === YOUR_SPACE_HREF) return
  e.preventDefault()
  getSpaces()
    .then((spaces) => go(lastSpaceHref(last, spaces as SpaceChoice[])))
    .catch(() => go(YOUR_SPACE_HREF))
}
