import { createContext, useContext } from 'react'
import type { PlaceRef } from './startPlace'
import type { DockWidth } from './useDockWidth'

/** The conversation in the dock. `basePath` is the place's list when it came from a conversation's own address. */
export interface OpenConversation {
  conversationId: string
  basePath: string | null
}

/**
 * How the right panel is shown, whatever the width: beside the canvas (sliding over it when medium, full screen when
 * narrow), maximised as the content area (`expanded`), or hidden (`collapsed`: only the right rail left; on a phone,
 * folded away). Never a remount between them.
 */
export type DockPosition = 'docked' | 'expanded' | 'collapsed'

/**
 * The three docked views of the right panel (the board's f2): the open conversation, the Conversations list, and a new
 * conversation's draft. One is shown at a time; each keeps its own state while another is.
 */
export type DockView = 'chat' | 'list' | 'new'

/** A task whose conversation is to be started in the dock. */
export interface TaskTarget {
  taskId: string
  taskKey: string
  /** The agent working on it, who leads the conversation. */
  agentName: string | null
}

/**
 * A new conversation being written in the panel's New view, before its first message (spec §10). One at a time; it
 * waits, with a dot on New, while another view is shown, until it is sent or discarded.
 */
export interface DockDraft {
  /** The task a conversation is about, when it is one: *Talk about this task* on its page. Its first message creates the task's conversation. */
  task?: TaskTarget | null
  /** The place the canvas was on when it was started: *You're here*, and the place first chosen. */
  place: PlaceRef
  /** The agent the box starts with (*Talk to <agent>*), or null for the place's usual one. */
  agentId: string | null
  /** Counts each ask for a new conversation, so asking again while the draft shows can refocus its box. */
  asked: number
  /** Ends the draft: the panel shows the open conversation, or hides when there is none. */
  discard: () => void
  /** Its first message was sent: the draft ends, and the new conversation opens in Chat. */
  started: () => void
}

export interface DockValue {
  open: OpenConversation | null
  draft: DockDraft | null
  /** How the dock is shown at the window's width (spec §12). */
  width: DockWidth
  /** The view the panel shows, or shows again when it is brought back. */
  view: DockView
  /** Opens a conversation in Chat; the canvas stays where it is. */
  openConversation: (conversationId: string, basePath: string | null, how?: { replace?: boolean }) => void
  /** Starts a new conversation in `place` in the New view, replacing any draft there was. */
  startNew: (place: PlaceRef, agentId?: string | null, task?: TaskTarget | null) => void
  /** The open conversation is gone (deleted, archived): Chat is emptied and the list shown. */
  close: () => void
  /** The open conversation cannot be read for good (gone, or no longer the person's): it is not remembered for the next load. */
  forget: () => void
  position: DockPosition
  setPosition: (position: DockPosition) => void
  /** Shows a view in the panel (New with no draft starts one where the canvas is). */
  show: (view: DockView) => void
  /** A press on a rail item: shows its view, or hides the panel when it is the one shown. */
  toggleView: (view: DockView) => void
  /** ⌘J: hides the panel, or brings back the last view. */
  toggle: () => void
  /** The shown view becomes the content area (`expanded`), with its own address; `restore` puts it back beside the page. */
  maximise: () => void
  restore: () => void
}

// Null where no root shell is drawn (a page rendered alone): a conversation's page then shows it in the canvas.
export const DockContext = createContext<DockValue | null>(null)

export function useDock(): DockValue | null {
  return useContext(DockContext)
}

/** True under the root shell, whose dock shows conversations at every width, so a conversation's own page need not. */
export function useDocked(): boolean {
  return useDock() !== null
}

/** Whether the panel is shown: neither hidden nor folded away. */
export function panelShown(dock: DockValue | null): dock is DockValue {
  return dock !== null && dock.position !== 'collapsed'
}
