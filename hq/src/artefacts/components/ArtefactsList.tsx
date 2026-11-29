import type { ReactNode } from 'react'
import { useBackgroundRead, type BackgroundQuery } from '@agenthix/ui/attention'
import { EmptyState, FOCUS_RING_INSET, ROW_ITEM } from '@agenthix/ui/primitives'
import { useFileViewer } from '../../storage/pages/viewer/useFileViewer'
import type { ArtefactView } from '../rows'
import { agoWords, groupByRecency, kindWords } from '../artefactWords'
import { ArtefactKindIcon } from './ArtefactCard'

export type ListedArtefact = ArtefactView & { conversationTitle: string | null; taskId: string | null; placeName?: string }

/** "Conversation “Checkout redesign”", or a task's conversation when it has no title of its own. */
export function conversationWords(row: Pick<ListedArtefact, 'conversationTitle' | 'taskId'>): string {
  if (row.conversationTitle) return `Conversation “${row.conversationTitle}”`
  return row.taskId ? "A task's conversation" : 'A conversation'
}

/** "Page · Storefront · Conversation “Launch plan” · updated just now". */
export function listedLine(row: ListedArtefact, now: Date = new Date()): string {
  const ago = agoWords(row.updatedAt, now)
  return [kindWords(row.kind), row.placeName, conversationWords(row), ago && `updated ${ago}`].filter(Boolean).join(' · ')
}

/**
 * A list of artefacts across conversations (artefacts spec *Screens*: a project's Artefacts tool and Your artefacts),
 * grouped Today · This week · Older, each naming the conversation that made it (and, across places, its place).
 * Opening one gives its full-screen view with the chat panel closed. A read that did not come back says so in place,
 * with Try again; nothing yet says what will be here.
 */
export function ArtefactsList({ query, rows, empty, heading }: {
  query: BackgroundQuery
  rows: readonly ListedArtefact[] | undefined
  empty: string
  heading?: ReactNode
}) {
  const read = useBackgroundRead(query, { what: 'The artefacts' })
  const { open } = useFileViewer()
  let body: ReactNode
  if (!rows) body = read.failedWithoutData ? read.nudge : <p className="py-3 text-small text-text-muted">Loading…</p>
  else if (rows.length === 0) body = <EmptyState variant="inline" title={empty} />
  else {
    body = (
      <>
        {read.nudge}
        {groupByRecency(rows).map(group => (
          <section key={group.label} aria-label={group.label}>
            <h3 className="mt-3 text-micro font-medium uppercase tracking-wide text-text-muted">{group.label}</h3>
            <ul className="mt-1 space-y-0.5">
              {group.rows.map(row => (
                <li key={row.id}>
                  <button type="button" onClick={() => open({ kind: 'artefact', id: row.id, from: { kind: 'page' } })} aria-label={`Open ${row.title}`}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left ${ROW_ITEM} ${FOCUS_RING_INSET}`}>
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-text-secondary"><ArtefactKindIcon kind={row.kind} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-small font-medium text-text-primary">{row.title}</span>
                      <span className="block truncate text-micro text-text-muted">{listedLine(row)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </>
    )
  }
  return (
    <div className="mx-auto w-full max-w-[720px] px-4 py-6 lg:px-8" data-testid="artefacts-list">
      {heading}
      {body}
    </div>
  )
}
