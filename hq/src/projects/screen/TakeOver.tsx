import { useState, type ReactNode } from 'react'
import type { ProjectCardAction } from '@agenthix/ui/projects'
import { Link, useNavigate } from 'react-router'
import { useAction, takeOverProject } from 'wasp/client/operations'
import { Button, ConfirmDialog, FOCUS_RING } from '@agenthix/ui/primitives'
import { timeAgo } from '@agenthix/ui/agents'
import { useAttention } from '../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../shared/failureWords'
import type { OrgAdminProjectFact } from '../orgAdminFacts'
import { momentDay } from './projectDays'

/** The facts of a project an org admin is not in, as the server sends them over the wire. */
export type ProjectFact = Omit<OrgAdminProjectFact, 'lastActivityAt' | 'closedAt'> & { lastActivityAt: string | Date; closedAt?: string | Date | null }

export const TAKE_OVER_LABEL = 'Take over administration…'

/**
 * Take over administration (spaces spec S9c, screens N21a): the confirm, saying what it does and that its members are
 * told; then the project opens. A press that fails says why in the attention dialog, with Try again.
 */
export function useTakeOver(): { ask: (project: { id: string; name: string }) => void; dialogs: ReactNode } {
  const navigate = useNavigate()
  const takeOver = useAction(takeOverProject)
  const attention = useAttention()
  const [asking, setAsking] = useState<{ id: string; name: string } | null>(null)
  const [busy, setBusy] = useState(false)

  const confirm = async (fact: { id: string; name: string }) => {
    setBusy(true)
    try {
      const { key } = await takeOver({ projectId: fact.id })
      setAsking(null)
      navigate(`/projects/${key}`)
    } catch (err) {
      setAsking(null)
      attention.show({
        title: `You did not take over ${fact.name}`,
        text: pressFailureWords(err, 'HQ did not make you its admin.'),
        retry: () => void confirm(fact),
      })
    } finally {
      setBusy(false)
    }
  }

  const dialogs = (
    <>
      <ConfirmDialog
        open={asking !== null}
        title={asking ? `Take over ${asking.name}?` : ''}
        description={asking ? `You become an admin of ${asking.name}. Its members are told, and you can then read and change everything in it.` : ''}
        confirmLabel="Take over"
        busy={busy}
        onConfirm={() => asking && void confirm(asking)}
        onCancel={() => setAsking(null)}
      />
      {attention.dialog}
    </>
  )
  return { ask: setAsking, dialogs }
}

function adminsLine(fact: ProjectFact): string {
  if (fact.admins.length === 0) return 'No admin'
  return `${fact.admins.length === 1 ? 'Admin' : 'Admins'}: ${fact.admins.map(a => a.name).join(', ')}`
}

const membersLine = (fact: ProjectFact) => `${fact.memberCount} ${fact.memberCount === 1 ? 'member' : 'members'}`

/**
 * What an org admin sees of a project they are not in: that it exists, whether it is closed, and nothing of its work
 * (S9b), the day it closed in the words its members read. On a card the
 * lines speak for themselves; `labelled`, on the facts page where they stand alone, each has its label beside it.
 */
export function ProjectFactLines({ fact, labelled = false }: { fact: ProjectFact; labelled?: boolean }) {
  if (labelled) {
    const rows: [string, string][] = [
      ['Space', fact.space.name],
      ['Key', fact.key],
      ...(fact.closedAt ? [['Closed', momentDay(fact.closedAt)] as [string, string]] : []),
      [fact.admins.length === 1 ? 'Admin' : 'Admins', fact.admins.length ? fact.admins.map(a => a.name).join(', ') : 'None'],
      ['Members', String(fact.memberCount)],
      ['Last active', timeAgo(fact.lastActivityAt)],
    ]
    return (
      <dl data-testid="fact-lines" className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 text-body">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-text-muted">{label}</dt>
            <dd className="min-w-0 truncate text-text-primary">{value}</dd>
          </div>
        ))}
      </dl>
    )
  }
  return (
    <dl className="space-y-0.5 text-small text-text-secondary">
      {fact.closedAt && <div><dt className="sr-only">Closed</dt><dd>Closed {momentDay(fact.closedAt)}</dd></div>}
      <div><dt className="sr-only">Space</dt><dd>{fact.space.name} · {fact.key}</dd></div>
      <div><dt className="sr-only">Admins</dt><dd>{adminsLine(fact)}</dd></div>
      <div>
        <dt className="sr-only">Members and last activity</dt>
        <dd>{membersLine(fact)} · active {timeAgo(fact.lastActivityAt)}</dd>
      </div>
    </dl>
  )
}

/**
 * A project's card for an org admin outside it (N21a): its facts and the take-over; its name opens the same facts.
 * Its buttons are one size, side by side in a row of their own at its foot, wrapping when the card is narrow; `move`,
 * an org admin's Move (S20), is one of them. Below `md` it is a compact row with no card frame, as `ProjectCard` is.
 */
export function ProjectFactCard({ fact, onTakeOver, move }: { fact: ProjectFact; onTakeOver: () => void; move?: ProjectCardAction }) {
  return (
    <article
      aria-label={fact.name}
      className="flex h-full flex-col gap-2 rounded-lg px-1 py-2 md:gap-3 md:rounded-xl md:border md:border-border-subtle md:bg-surface-1 md:p-4"
    >
      <div className="min-w-0 flex-1">
        <h3 className="truncate text-body font-medium text-text-primary">
          <Link to={`/projects/${fact.key}`} className={`rounded hover:underline ${FOCUS_RING}`}>{fact.name}</Link>
        </h3>
        <ProjectFactLines fact={fact} />
      </div>
      <div data-testid="fact-card-actions" className="flex flex-wrap gap-2 md:border-t md:border-border-subtle md:pt-3">
        <Button variant="secondary" onClick={onTakeOver}>{TAKE_OVER_LABEL}</Button>
        {move && <Button variant="secondary" aria-label={move.name} onClick={move.onPress}>{move.label}</Button>}
      </div>
    </article>
  )
}
