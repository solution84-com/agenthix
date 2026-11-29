import type { ArtefactView } from '../rows'

export const NOW = new Date('2026-11-24T10:00:00.000Z')
export const ago = (ms: number, now: Date = NOW) => new Date(now.getTime() - ms).toISOString()

/** An artefact as the screens are shown it: a page of three files, shown a minute ago, published just now. */
export function artefact(over: Partial<ArtefactView> = {}, now: Date = NOW): ArtefactView {
  return {
    id: '20261124T095900000Z-aaaa1111', conversationId: 'c1', channelId: null, title: 'Checkout', kind: 'page', entry: 'index.html',
    files: [{ path: 'index.html', size: 1200 }, { path: 'style.css', size: 300 }, { path: 'images/logo.png', size: 4000 }],
    state: 'shown', madeByAgentId: 'a1', shownAfterSeq: 3, firstShownAt: ago(60_000, now), updatedAt: ago(10_000, now),
    deletedAt: null, goneAt: null, copyTo: { any: true }, ...over,
  }
}
