import type { DockView } from './DockContext'

/**
 * What the right panel remembers on this device (F3): whether it was shown, which view, and the conversation last open
 * in Chat. Written only by the person's own choices (the rail, ⌘J, opening or closing a conversation), never by the
 * panel giving way to the page on a narrower window.
 */
export interface DockMemory {
  shown: boolean
  view: DockView
  conversationId: string | null
}

const KEY = 'dock-panel'
const VIEWS: readonly DockView[] = ['chat', 'list', 'new']
export const NOTHING_REMEMBERED: DockMemory = { shown: false, view: 'chat', conversationId: null }

export function readDockMemory(): DockMemory {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<DockMemory> | null
    if (!stored) return NOTHING_REMEMBERED
    return {
      shown: stored.shown === true,
      view: VIEWS.includes(stored.view as DockView) ? (stored.view as DockView) : 'chat',
      conversationId: typeof stored.conversationId === 'string' && stored.conversationId ? stored.conversationId : null,
    }
  } catch {
    return NOTHING_REMEMBERED
  }
}

export function rememberDock(change: Partial<DockMemory>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readDockMemory(), ...change }))
  } catch { /* not kept: the panel still works for this page's life */ }
}
