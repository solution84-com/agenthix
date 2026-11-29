/**
 * The words of an artefact's Share preview (artefacts spec section 9 and *Screens*; mock-up 04, its artefact state):
 * every file in one line, the files the page does not show, and what the copy is.
 */
import { listed } from '../conversations/components/parts/partsWords'
import type { ArtefactView } from './rows'

/**
 * Whether *Share…* is offered (artefacts spec section 9): only for an artefact of a place's channel (or the person's own
 * Private channel), shown; one of the main conversation is everyone's already. The server decides again.
 */
export const mayShare = (view: Pick<ArtefactView, 'channelId' | 'state'>): boolean => view.channelId !== null && view.state === 'shown'

/** "Shares all 4 files: index.html, style.css, data.json, old-draft.png", every file named, none left out. */
export function filesLine(files: readonly { path: string }[]): { lead: string; names: string } {
  const names = files.map(f => f.path).join(', ')
  return { lead: files.length === 1 ? 'Shares its one file:' : `Shares all ${files.length} files:`, names }
}

/** The warning for files the page never names: shared all the same, though nobody sees them on the page. */
export function notShownLine(notShown: readonly string[]): string | null {
  if (notShown.length === 0) return null
  return notShown.length === 1
    ? `${notShown[0]} isn’t shown by the page, but it is shared too.`
    : `${listed(notShown)} aren’t shown by the page, but they are shared too.`
}

/** "A copy goes into Storefront, marked “from Payments”. Later changes in Payments don’t follow it; sharing again replaces it." */
export function copyLine(into: string, from: string): string {
  return `A copy goes into ${into}, marked “from ${from}”. Later changes in ${from} don’t follow it; sharing again replaces it.`
}

/** "Page · updated 10:27 · by Kernel in Payments". */
export function previewMeta(kind: string, updated: string | null, agent: string | null, from: string): string {
  return [kind, updated ? `updated ${updated}` : null, agent ? `by ${agent} in ${from}` : `in ${from}`].filter(Boolean).join(' · ')
}
