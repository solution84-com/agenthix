import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from 'react'
import { ChevronRight, Link2, MessageSquare, MoreHorizontal, Pencil, SearchX, Trash2 } from 'lucide-react'
import type { CommentView } from '@agenthix/core'
import { BUTTON_GHOST, CARD_CHOSEN, CARD_CLICKABLE, FOCUS_RING, OPENS_MENU, PopSheet } from '@agenthix/ui/primitives'
import { MenuItem } from '../../artefacts/components/ArtefactMenu'
import { fileStateWords, partName, partQuote, resolvedWords, timeWords } from '../commentWords'
import type { CommentPeople } from '../hooks/useCommentPeople'
import { AuthorPicture, CommentNumber, useStateChip } from './commentBits'
import { MentionButton, type CommentMention } from './CommentMention'

export { SMALL_BUTTON } from './commentBits'
const MORE = (phone: boolean) => `flex ${phone ? 'h-11 w-11' : 'h-7 w-7'} items-center justify-center rounded-lg ${BUTTON_GHOST} ${FOCUS_RING}`

export type CommentMenuActions = { onEdit?: () => void; onDelete?: () => void; onCopyLink?: () => void }

/** ⋯ of a comment: Edit and Delete for its author until it is sent; Copy link. */
export function CommentMore({ label, menu, phone }: { label: string; menu: CommentMenuActions; phone: boolean }) {
  const [open, setOpen] = useState(false)
  if (!menu.onEdit && !menu.onDelete && !menu.onCopyLink) return null
  const pick = (run: () => void) => () => { setOpen(false); run() }
  return (
    <div className="relative">
      <button type="button" aria-label="More" title="More" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} className={`${MORE(phone)} ${OPENS_MENU}`}>
        <MoreHorizontal size={16} aria-hidden />
      </button>
      {open && (
        <PopSheet label={label} onClose={() => setOpen(false)} width="sm:w-48">
          {menu.onEdit && <MenuItem icon={<Pencil size={14} />} label="Edit" onClick={pick(menu.onEdit)} />}
          {menu.onCopyLink && <MenuItem icon={<Link2 size={14} />} label="Copy link" onClick={pick(menu.onCopyLink)} />}
          {menu.onDelete && <MenuItem icon={<Trash2 size={14} />} label="Delete" danger separator onClick={pick(menu.onDelete)} />}
        </PopSheet>
      )}
    </div>
  )
}

/** A comment's words cut to two lines, with *Show more* (opening them in place) only when they were cut. */
function Clamped({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [cut, setCut] = useState(false)
  const [whole, setWhole] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || whole) return
    const measure = () => setCut(el.scrollHeight > el.clientHeight + 1)
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [text, whole])
  const toggle = (e: MouseEvent) => { e.stopPropagation(); setWhole(!whole) }
  return (
    <>
      <p ref={ref} data-testid="comment-says" className={`whitespace-pre-wrap break-words text-small text-text-primary ${whole ? '' : 'line-clamp-2'}`}>{text}</p>
      {(cut || whole) && (
        <button type="button" onClick={toggle} aria-expanded={whole}
          className={`rounded text-micro font-medium text-text-secondary hover:text-text-primary hover:underline max-lg:min-h-8 ${FOCUS_RING}`}>
          {whole ? 'Show less' : 'Show more'}
        </button>
      )}
    </>
  )
}

type TileProps = {
  comment: CommentView
  n: number
  people: CommentPeople
  lost: boolean
  phone: boolean
  mention?: CommentMention
  /** Opens its thread in the side panel: the part's name (the keyboard's button) and *Open thread ›*. */
  onOpen: () => void
}

/**
 * A comment's tile, the same four lines at most wherever it is (the board's tile, version 4): its number, the part's
 * name on one line, the one state chip (*Unpinned*), when; the words in two lines with *Show more*; the latest reply in
 * two lines with its author's picture and name; then Mention (or *Mentioned* while its chip is in the message box), how
 * many replies, and *Open thread ›*. Resolve, Reply and ⋯ are in the thread.
 */
function Tile({ comment, n, people, lost, phone, mention, onOpen }: TileProps) {
  const resolved = comment.state === 'resolved'
  const author = people(comment.by)
  const last = comment.replies[comment.replies.length - 1]
  const lastPerson = last ? people(last.by) : null
  const name = partName(comment.part)
  const flag = fileStateWords(comment, lost)
  const quote = partQuote(comment.part)
  const state = useStateChip(flag && { tag: flag.tag, why: `${flag.why}${quote ? ` It was: “${partName(comment.part, 80)}”.` : ''}` }, <SearchX size={12} aria-hidden />)
  const replies = comment.replies.length
  const open = (e: MouseEvent) => { e.stopPropagation(); onOpen() }
  return (
    <>
      <div className="flex items-center gap-2">
        <CommentNumber n={n} resolved={resolved} />
        <button type="button" onClick={open} aria-label={`Comment ${n}, ${name}: open its thread`}
          className={`min-w-0 flex-1 truncate rounded text-left text-small font-medium text-text-primary ${FOCUS_RING}`}>
          {name}
        </button>
        {state.chip}
        <span className="shrink-0 text-micro text-text-muted">{author.me ? '' : `${author.name} · `}{timeWords(comment.at)}</span>
      </div>
      <div className="pl-7">
        {state.words}
        <div className="pt-0.5"><Clamped text={comment.says} /></div>
        {last && lastPerson && (
          <div className="mt-1.5 flex items-start gap-2" data-testid="latest-reply">
            <AuthorPicture person={lastPerson} />
            <p className="min-w-0 flex-1 line-clamp-2 break-words text-small text-text-secondary">
              <span className="font-medium text-text-primary">{lastPerson.name}</span>{' · '}
              {last.says ?? `replied in a conversation${last.movedFrom ? (last.movedFrom.removed ? ' · removed the part' : ' · moved') : ''}`}
            </p>
          </div>
        )}
        {resolved && comment.resolved && <p className="mt-1 text-micro text-text-muted">{resolvedWords(people(comment.resolved.by).name, comment.resolved.at)}</p>}
        <div className="mt-2 flex items-center gap-2.5 text-micro text-text-muted">
          <MentionButton comment={comment} mention={mention} phone={phone} />
          {replies > 0 && <span className="inline-flex items-center gap-1"><MessageSquare size={12} aria-hidden />{replies === 1 ? '1 reply' : `${replies} replies`}</span>}
          {/* For the pointer: the part's name is the same button for the keyboard, so this one is not a second stop. */}
          <button type="button" tabIndex={-1} aria-hidden onClick={open} data-testid="open-thread"
            className={`ml-auto inline-flex items-center gap-0.5 rounded-lg px-1.5 py-0.5 font-medium text-text-secondary hover:bg-surface-hover hover:text-text-primary ${phone ? 'min-h-8' : ''}`}>
            Open thread<ChevronRight size={14} aria-hidden />
          </button>
        </div>
      </div>
    </>
  )
}

/**
 * One comment in the list, a card: the tile. A press on the card opens the thread, or, on the chosen card, lets go of
 * it (`onPress`; the owner, 28 Nov); the part's name and *Open thread ›* always open the thread.
 */
export function CommentRow({ selected, onPress, ...tile }: TileProps & { selected: boolean; onPress?: () => void }) {
  const { comment } = tile
  const row = useRef<HTMLLIElement>(null)
  // Chosen from its pin, the card is brought into the list's view.
  useEffect(() => { if (selected) row.current?.scrollIntoView?.({ block: 'nearest' }) }, [selected])
  return (
    <li ref={row} onClick={onPress ?? tile.onOpen} data-testid="comment-row" data-comment={comment.id} aria-current={selected || undefined}
      className={`cursor-pointer rounded-xl border bg-card px-3 py-2.5 focus-within:border-border-strong ${CARD_CLICKABLE} ${selected ? CARD_CHOSEN : ''}`}>
      <Tile {...tile} />
    </li>
  )
}

/** The tile without a card of its own, for a pin's card, which is the card: a press on it opens the thread. */
export function CompactComment(tile: TileProps & { chosen: boolean }) {
  const { chosen, ...rest } = tile
  return (
    <div onClick={rest.onOpen} data-testid="pin-card-comment" data-comment={rest.comment.id} aria-current={chosen || undefined}
      className="cursor-pointer rounded-lg px-1 py-1.5 hover:bg-surface-hover">
      <Tile {...rest} />
    </div>
  )
}
