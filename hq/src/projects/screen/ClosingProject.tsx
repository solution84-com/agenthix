import { useState, type ReactNode } from 'react'
import { useAction, useQuery, getProjectClosing, closeProject, reopenProject } from 'wasp/client/operations'
import { Button, ConfirmDialog } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { useAttention } from '../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../shared/failureWords'
import type { ProjectClosing } from '../closeProject'
import { closedLine } from './projectDays'

type Closing = Omit<ProjectClosing, 'closed'> & { closed: { at: string | Date; by: { name: string } | null } | null }

/** Close's confirm (spaces spec S19): what happens, then the runs that stop and what switches off, by name. */
export function closeConsequences(c: Pick<Closing, 'runsThatStop' | 'tasksWithdrawn' | 'routinesThatSwitchOff'>): string[] {
  const lines = [
    'It becomes read-only for everyone, its admins included.',
    'Nothing starts in it, and nothing is deleted. Reopen undoes it.',
  ]
  if (c.runsThatStop.length > 0) lines.push(`These runs stop now: ${c.runsThatStop.map(r => r.name).join('; ')}.`)
  if (c.tasksWithdrawn > 0) lines.push(`${c.tasksWithdrawn} ${c.tasksWithdrawn === 1 ? 'task waiting to start goes' : 'tasks waiting to start go'} back to Not started.`)
  if (c.routinesThatSwitchOff.length > 0) {
    lines.push(`These routines switch off, and stay off after Reopen until someone turns them on: ${c.routinesThatSwitchOff.map(r => r.title).join(', ')}.`)
  } else {
    lines.push('Its routines switch off.')
  }
  return lines
}

/** Whether it is closed, by whom, and what Close would do: read only by its members (the server refuses anyone else). */
export function useProjectClosing(projectId: string | undefined, isMember: boolean) {
  const query = useQuery(getProjectClosing, projectId ? { projectId } : undefined, { enabled: !!projectId && isMember })
  return { query, closing: query.data as Closing | undefined }
}

function useReopen(project: { id: string; name: string }) {
  const reopen = useAction(reopenProject)
  const attention = useAttention()
  const [busy, setBusy] = useState(false)
  const run = async () => {
    setBusy(true)
    try {
      await reopen({ projectId: project.id })
    } catch (err) {
      attention.show({ title: `${project.name} was not reopened`, text: pressFailureWords(err, 'HQ did not reopen it. Nothing was changed.'), retry: () => void run() })
    } finally {
      setBusy(false)
    }
  }
  return { reopen: run, busy, dialog: attention.dialog }
}

/**
 * The closed line at the top of every screen of a closed project (screens N21): who closed it and when, and Reopen
 * for its admins. A quiet line, not a toned box: it is the project's state, not an error.
 */
export function ClosedBanner({ project, closedAt, isMember }: { project: { id: string; name: string }; closedAt: string | Date | null | undefined; isMember: boolean }) {
  const { closing } = useProjectClosing(closedAt ? project.id : undefined, isMember)
  const { reopen, busy, dialog } = useReopen(project)
  if (!closedAt) return null
  return (
    <div role="status" aria-label="Closed" className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border-subtle px-4 py-2 text-small text-text-secondary lg:px-6">
      <span className="min-w-0 flex-1">{closedLine(closing?.closed?.at ?? closedAt, closing?.closed?.by?.name)}</span>
      {closing?.mayReopen && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void reopen()}>{busy ? 'Reopening…' : 'Reopen'}</Button>}
      {dialog}
    </div>
  )
}

/**
 * Close and Reopen in a project's Settings, for its admins (spaces spec S18, S19; screens N21). Close asks first,
 * listing what happens and the runs that stop; a closed project says who closed it and offers Reopen.
 */
export function CloseSection({ project, isMember }: { project: { id: string; name: string }; isMember: boolean }) {
  const { query, closing } = useProjectClosing(project.id, isMember)
  const read = useBackgroundRead(query, { what: 'Whether it can be closed' })
  const close = useAction(closeProject)
  const attention = useAttention()
  const reopening = useReopen(project)
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!closing) return read.failedWithoutData ? read.nudge : <p className="text-small text-text-muted">Loading…</p>

  const confirm = async () => {
    setBusy(true)
    try {
      await close({ projectId: project.id })
      setAsking(false)
    } catch (err) {
      setAsking(false)
      attention.show({ title: `${project.name} was not closed`, text: pressFailureWords(err, 'HQ did not close it. Nothing was changed.'), retry: () => void confirm() })
    } finally {
      setBusy(false)
    }
  }

  let body: ReactNode
  if (closing.refusal) body = <p className="text-small text-text-muted">{closing.refusal}</p>
  else if (closing.closed) {
    body = (
      <div className="space-y-2">
        <p className="text-body text-text-secondary">{closedLine(closing.closed.at, closing.closed.by?.name)}</p>
        {closing.mayReopen && (
          <Button variant="secondary" disabled={reopening.busy} onClick={() => void reopening.reopen()}>{reopening.busy ? 'Reopening…' : 'Reopen'}</Button>
        )}
        <p className="text-small text-text-muted">Its routines stay off after Reopen until someone turns them on.</p>
      </div>
    )
  } else if (closing.mayClose) {
    body = (
      <div className="space-y-2">
        <p className="text-small text-text-muted">When its work is done, close it: everything is kept and read-only, and it leaves active lists.</p>
        <Button variant="secondary" onClick={() => setAsking(true)}>Close project…</Button>
      </div>
    )
  } else body = <p className="text-small text-text-muted">Its admins close it when its work is done.</p>

  return (
    <>
      {body}
      <ConfirmDialog
        open={asking}
        title={`Close ${project.name}?`}
        confirmLabel="Close project"
        busy={busy}
        onConfirm={() => void confirm()}
        onCancel={() => setAsking(false)}
      >
        {/* A long list of runs scrolls here, so Close project stays in view on a short window. */}
        <ul className="max-h-[50vh] list-disc space-y-1 overflow-y-auto pl-5">{closeConsequences(closing).map(l => <li key={l}>{l}</li>)}</ul>
      </ConfirmDialog>
      {attention.dialog}
      {reopening.dialog}
    </>
  )
}
