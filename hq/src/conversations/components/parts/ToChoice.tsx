import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Lock, Users } from 'lucide-react'
import { getCommentSendWhere, useQuery } from 'wasp/client/operations'
import type { CommentSendWhere, ConversationPartView } from '@agenthix/core'
import { FOCUS_RING, MENU_ITEM, MENU_ITEM_CHOSEN, Tooltip, useRefusal, withoutHover } from '@agenthix/ui/primitives'
import { useParts, type PartsState } from './useConversationParts'
import { readersLine, samePart, sendHeldWords, toChoiceLabel, toLabel } from './partsWords'

/** A part as the comments in the tray put the message: where hq will send it, whatever *To:* says. */
function partOfWhere(where: CommentSendWhere | undefined, parts: PartsState): ConversationPartView | null {
  if (!where || where.kind === 'refused') return null
  if (where.kind === 'main') return { kind: 'main' }
  if (where.kind === 'private') return parts.parts.find(p => p.kind === 'private') ?? { kind: 'private', channelId: null }
  return parts.parts.find(p => p.kind === 'place' && p.place === where.place)
    ?? { kind: 'place', channelId: '', place: where.place, name: where.name, people: [] }
}

/**
 * Where the message goes, while comments in the tray decide it: hq sends a message carrying them to the part they
 * may go to (comments spec section 6), so *To:* shows that part and the message is sent with none. Null when *To:*
 * decides.
 */
export function useTrayPart(commentIds: readonly string[]): ConversationPartView | null {
  const parts = useParts()
  const asks = !!parts && commentIds.length > 0
  const { data } = useQuery(getCommentSendWhere, { conversationId: parts?.conversationId ?? '', comments: [...commentIds] }, { enabled: asks })
  return asks && parts ? partOfWhere(data as CommentSendWhere | undefined, parts) : null
}

const BUTTON = 'inline-flex max-w-full min-w-0 items-center gap-1 whitespace-nowrap rounded-lg border border-border-subtle px-2 py-1 text-small text-text-secondary hover:bg-surface-hover hover:text-text-primary max-lg:min-h-10'
const FIXED_BY_COMMENTS = 'The comments going with this message decide who reads it. Remove them to choose.'

/**
 * The message box's *To:* (spec section 5, *Who your message goes to*): drawn only for someone who reads more than
 * the main conversation. *To: everyone*, *To: Payments only* (one for each place's part they read), *To: only you*.
 * It stays where they last sent until they change it, so a slip sends to fewer people, never more.
 */
export function ToChoice({ fixed }: { fixed: ConversationPartView | null }) {
  const parts = useParts()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const refused = useRefusal(fixed ? { reason: FIXED_BY_COMMENTS, title: 'Who this goes to is set' } : undefined)
  useEffect(() => {
    if (!open) return
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    document.addEventListener('mousedown', away)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc) }
  }, [open])
  if (!parts || !parts.choose) return null
  const shown = fixed ?? parts.to
  const label = toLabel(shown)
  const button = (
    <button type="button" aria-label={`Who this goes to: ${label.slice(4)}`} aria-haspopup="menu" aria-expanded={open}
      {...refused.props} onClick={refused.props.onClick ?? (() => setOpen(o => !o))}
      className={`${fixed ? withoutHover(BUTTON) : BUTTON} ${FOCUS_RING}`} data-testid="to-choice">
      {shown.kind !== 'main' && <Lock size={12} aria-hidden className="shrink-0" />}
      <span className="min-w-0 truncate">{label}</span>
      <ChevronDown size={12} aria-hidden className="shrink-0 text-text-muted" />
    </button>
  )
  return (
    <div ref={box} className="relative min-w-0 max-w-max">
      {refused.tooltip ? <Tooltip label={refused.tooltip} side="top" wrap>{button}</Tooltip> : button}
      {refused.dialog}
      {open && <>
        <div className="fixed inset-0 z-30 bg-scrim sm:hidden" onClick={() => setOpen(false)} />
        <div role="menu" aria-label="Who this goes to"
          className="z-40 border border-border bg-popover p-1.5 shadow-pop max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:rounded-t-xl max-sm:pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:absolute sm:bottom-full sm:left-0 sm:mb-1 sm:w-64 sm:rounded-xl">
          <span aria-hidden className="mx-auto mb-1 mt-0.5 block h-1 w-9 rounded-full bg-border sm:hidden" />
          {parts.parts.map((p) => {
            const chosen = samePart(p, parts.to)
            return (
              <button key={p.kind === 'main' ? 'main' : p.kind === 'place' ? p.channelId : 'private'} type="button" role="menuitemradio" aria-checked={chosen}
                onClick={() => { parts.setTo(p); setOpen(false) }} className={chosen ? MENU_ITEM_CHOSEN : MENU_ITEM}>
                {p.kind === 'main' ? <Users size={14} aria-hidden className="mt-0.5 shrink-0" /> : <Lock size={14} aria-hidden className="mt-0.5 shrink-0" />}
                <span className="min-w-0 flex-1">
                  <span className="block">{toChoiceLabel(p)}</span>
                  <span className="block text-micro text-text-muted">{readersLine(p, parts.others, p.kind === 'place' ? parts.agentsOf(p.channelId) : [])}</span>
                </span>
                {chosen && <Check size={14} aria-hidden className="mt-0.5 shrink-0" />}
              </button>
            )
          })}
        </div>
      </>}
    </div>
  )
}

/** The line under the message box of a conversation more than one person is in: exactly who can read what is typed. */
export function ReadersLine({ fixed }: { fixed: ConversationPartView | null }) {
  const parts = useParts()
  if (parts?.sendHeld) {
    return <p data-testid="readers-line" className="flex items-center gap-1.5 px-3 pt-1.5 text-micro text-text-muted"><span role="status">{sendHeldWords(parts.sendHeld, parts.sendHeldError)}</span></p>
  }
  if (!parts || !parts.shared) return null
  const part = fixed ?? parts.to
  const words = part.kind === 'place' && part.channelId === ''
    ? `Only people who can access ${part.name} can read it`
    : readersLine(part, parts.others, part.kind === 'place' ? parts.agentsOf(part.channelId) : [])
  return (
    <p data-testid="readers-line" className="flex items-center gap-1.5 px-3 pt-1.5 text-micro text-text-muted">
      {part.kind === 'main' ? <Users size={12} aria-hidden className="shrink-0" /> : <Lock size={12} aria-hidden className="shrink-0" />}
      <span className="min-w-0 truncate">{words}</span>
    </p>
  )
}
