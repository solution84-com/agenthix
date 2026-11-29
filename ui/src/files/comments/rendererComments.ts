/**
 * A renderer's part in Comments mode (the unit's comments spec, *the part and re-finding it*, section 1): the view hands
 * a renderer that takes comments the open comments on its file and whether ＋ Add is picking; the renderer finds each
 * comment's part in the file as it is now (`locate`), draws a numbered pin there in its own terms (`pin`), outlines the
 * selected one and scrolls to it (`reveal`), and turns the person's selection into a part (`pick`). It only draws and
 * reports: hq's page makes the comment, from words typed there.
 */
import type { ReactNode } from 'react'
import type { CommentFileState, CommentPart, CommentPartKind } from '@agenthix/core'

/** An open comment as the renderer pins it: its number in the list, its part, and its file against where it was pinned. */
export interface CommentPinInput {
  id: string
  n: number
  part: CommentPart
  fileState: CommentFileState
  /** The first words, for the pin's accessible name: "Comment 2, Should next day be the default?". */
  words: string
}

export interface RendererComments {
  pins: readonly CommentPinInput[]
  /** The comment whose part is outlined and scrolled to. */
  selected: string | null
  /** ＋ Add is pressed: the next selection in the file is a pick. */
  picking: boolean
  /** The part picked and not yet added, outlined with a dashed line. */
  picked: CommentPart | null
  /** `page`: the part was proposed from inside a framed renderer's page (security rule 13). */
  onPick: (part: CommentPart, from?: 'page') => void
  /** A pin pressed: the comments it stands for (several when they sit at one spot). */
  onPinPress: (ids: readonly string[]) => void
  /**
   * A press on the file away from the pins and the card (in a framed page, the page taking the focus): the chosen
   * comment is chosen no more, its outline and card go. Not while ＋ Add is picking, when a press picks.
   */
  onDeselect?: () => void
  /** The comments whose part could not be found in the file as it is now: they read *Unpinned*, with no pin. */
  onLost: (ids: readonly string[]) => void
  /**
   * A pin's card (the reference's 03 A and 05 C): the comments of the pin pressed, and the card hq draws for them (each
   * as the list's compact card, with Mention and Open thread). The renderer only places it beside that pin; nothing of
   * it is in a framed renderer's page.
   */
  card?: PinCard | null
}

export type PinCard = { ids: readonly string[]; node: ReactNode }

/** What a renderer's registry entry says it can point at. A renderer without it offers no pick. */
export interface RendererCommentCapability {
  parts: readonly CommentPartKind[]
}
