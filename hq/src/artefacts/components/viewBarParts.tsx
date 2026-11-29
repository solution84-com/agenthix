import { MessageSquareText } from 'lucide-react'
import { DISABLED, FOCUS_RING } from '@agenthix/ui/primitives'

/**
 * The pieces the full-screen view's bar is drawn with (artefacts spec section 6), shared by an artefact's bar and a
 * file's, so the two bars are the same bar: only their actions differ.
 */
export const BAR_BUTTON = `relative inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-border bg-button-secondary px-3 text-small font-medium text-text-primary not-disabled:hover:bg-surface-hover not-disabled:hover:border-border-strong not-disabled:active:bg-surface-pressed ${DISABLED} ${FOCUS_RING}`
export const PHONE_ICON = `relative flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-hover hover:text-text-primary active:bg-surface-pressed ${FOCUS_RING}`
export const PHONE_BACK = `inline-flex h-11 items-center gap-0.5 rounded-lg pl-1 pr-2 text-small font-medium text-text-secondary hover:bg-surface-hover hover:text-text-primary ${FOCUS_RING}`
export const PRESSED = '!bg-selected text-text-primary'
export const LINK = `rounded text-link underline underline-offset-2 ${FOCUS_RING}`
export const BAR_HEADER = 'relative z-20 flex h-14 shrink-0 items-center gap-3 border-b border-border-subtle bg-surface-1 px-4'
export const PHONE_HEADER = 'shrink-0 border-b border-border-subtle px-2 pb-2 pt-1'
export const BAR_TITLE = 'min-w-0 max-w-[30%] shrink truncate text-h3 font-medium text-text-primary'
export const BADGE = 'inline-flex shrink-0 items-center gap-1 rounded-md bg-chip px-2 py-0.5 text-micro font-medium text-text-primary'

/** A count on Chat: the messages written while its panel was closed. */
export function Count({ n, phone }: { n: number; phone?: boolean }) {
  if (n <= 0) return null
  return (
    <span aria-hidden className={`absolute ${phone ? 'right-1 top-1' : '-right-1.5 -top-1.5'} flex h-4 min-w-4 items-center justify-center rounded-full bg-text-primary px-1 text-micro font-medium leading-none text-surface-1 ring-2 ring-surface-1`}>
      {n}
    </span>
  )
}

/** Chat's words for its accessible name: "Chat, 2 new" while messages were written with its panel closed. */
export const chatLabelOf = (count: number) => (count > 0 ? `Chat, ${count} new` : 'Chat')

const CHAT_PREF = 'artefact-chat-open'

/** Whether the person left Chat open last time, in either view: a convenience only, open when it can't be read. */
export function chatLeftOpen(): boolean {
  try {
    return globalThis.localStorage?.getItem(CHAT_PREF) !== 'closed'
  } catch {
    return true
  }
}

export function rememberChat(open: boolean) {
  try {
    globalThis.localStorage?.setItem(CHAT_PREF, open ? 'open' : 'closed')
  } catch {
    // Only a convenience: the panel opens as before.
  }
}

/** *Comments · n* in the bar (comments spec section 6), beside Chat: one of the right panel's two modes; `n` the open comments. */
export type CommentsBarButton = { on: boolean; count: number; onToggle: () => void }

export function CommentsButton({ comments, phone }: { comments: CommentsBarButton; phone: boolean }) {
  const label = `Comments · ${comments.count}`
  if (phone) {
    return (
      <button type="button" aria-label={label} aria-pressed={comments.on} onClick={comments.onToggle}
        className={`inline-flex h-11 shrink-0 items-center gap-1 rounded-lg px-2.5 text-small text-text-secondary hover:bg-surface-hover hover:text-text-primary ${FOCUS_RING} ${comments.on ? PRESSED : ''}`}>
        <MessageSquareText size={18} aria-hidden /><span className="tabular-nums">{comments.count}</span>
      </button>
    )
  }
  return (
    <button type="button" aria-pressed={comments.on} onClick={comments.onToggle} className={`${BAR_BUTTON} ${comments.on ? PRESSED : ''}`}>
      <MessageSquareText size={16} aria-hidden className="text-text-secondary" /><span>{label}</span>
    </button>
  )
}
