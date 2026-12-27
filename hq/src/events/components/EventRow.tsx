import { Link } from 'react-router'
import { ExternalLink } from 'lucide-react'
import { FOCUS_RING } from '@agenthix/ui/primitives'
import type { EventView } from '../store'
import { datesOf, dayHeading, labelOf, replacedWords, timeText, whoDid } from '../eventWords'

const ACT = `inline-flex items-center gap-1 rounded text-small text-link hover:underline max-sm:min-h-11 ${FOCUS_RING}`

export const eventAnchor = (id: string) => `event-${id}`

/** One event: when, who did what, its words, and what can be done about it. Nothing here edits it. */
export function EventRow({ e, mayAdd, mayRemoveText, shown, onGoTo, onCorrect, onRemoveText }: {
  e: EventView
  mayAdd: boolean
  mayRemoveText: boolean
  /** Whether an event is on the page now: one that replaced this is opened only then. */
  shown: (id: string) => boolean
  onGoTo: (id: string) => void
  onCorrect: () => void
  onRemoveText: () => void
}) {
  const label = labelOf(e.kind)
  const { who, did } = whoDid(e)
  const dates = datesOf(e)
  const about = e.title ?? who
  const actions = [
    e.link && (
      <a key="link" href={e.link} target="_blank" rel="noopener noreferrer" className={ACT} aria-label={`${e.kind === 'DECISION' ? 'Open where this was decided' : 'Open its link'}: ${about}`}>
        {e.kind === 'DECISION' ? 'Open where this was decided' : 'Open its link'}<ExternalLink size={13} aria-hidden />
      </a>
    ),
    e.open && <Link key="open" to={e.open.url} className={ACT} aria-label={`${e.open.what === 'milestone' ? 'Open the milestone' : 'Open Sprints'}: ${about}`}>{e.open.what === 'milestone' ? 'Open the milestone' : 'Open Sprints'}</Link>,
    mayAdd && e.correctable && <button key="correct" type="button" onClick={onCorrect} className={ACT} aria-label={`Correct this: ${about}`}>Correct this</button>,
    mayRemoveText && e.title !== null && <button key="remove" type="button" onClick={onRemoveText} className={ACT} aria-label={`Remove the text: ${about}`}>Remove the text…</button>,
  ].filter(Boolean)
  return (
    <li id={eventAnchor(e.id)} tabIndex={-1} className={`grid gap-x-4 gap-y-1 border-t border-border-subtle px-4 py-3 first:border-t-0 sm:grid-cols-[3.5rem_minmax(0,1fr)] ${FOCUS_RING}`}>
      <time dateTime={e.at} className="pt-0.5 text-small tabular-nums text-text-muted">{timeText(e.at)}</time>
      <div className="min-w-0 space-y-1">
        <p className="break-words text-small text-text-secondary">
          {label && <span className="mr-2 inline-block rounded bg-surface-2 px-2 py-0.5 font-medium text-text-primary">{label}</span>}
          <span className="font-medium text-text-primary">{who}</span> {did}
        </p>
        {e.title && <p className={`whitespace-pre-wrap break-words text-body ${e.replacedBy ? 'text-text-secondary' : 'text-text-primary'}`}>{e.title}</p>}
        {dates && <p className="text-small text-text-secondary">{dates}</p>}
        {e.reason && <p className="max-w-[68ch] whitespace-pre-wrap break-words text-small text-text-secondary">{e.reason}</p>}
        {e.blanked && <p className="text-small italic text-text-secondary">{e.blanked.by} removed the text, {dayHeading(e.blanked.at)}</p>}
        {e.replacedBy && (
          <p className="text-small text-warning">
            {shown(e.replacedBy.id)
              ? <button type="button" onClick={() => onGoTo(e.replacedBy!.id)} className={`rounded text-left underline max-sm:min-h-11 ${FOCUS_RING}`}>{replacedWords(e)}</button>
              : replacedWords(e)}
          </p>
        )}
        {actions.length > 0 && <div className="flex flex-wrap items-center gap-x-5 pt-0.5">{actions}</div>}
      </div>
    </li>
  )
}
