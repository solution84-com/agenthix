import { Button } from '@agenthix/ui/primitives'
import { heldForPersonWords, useTaskPerson } from './useTaskPerson'

/**
 * Now, for a task held because the person it is for could no longer work in the project (adr-0089): nothing failed, and
 * nothing of it starts until a project admin says who it is for. Once that person can work there again, keeping it for
 * them is one press.
 */
export function TaskLostAccess({ taskId, onChanged }: { taskId: string; onChanged: () => void }) {
  const { data, name, choose, busy, dialog } = useTaskPerson(taskId, onChanged)
  if (!data) return null
  const { onBehalfOf: { userId, mayWork }, canReassign } = data
  return (
    <section aria-label="Now" className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-card px-4 py-3">
      <div className="min-w-0 flex-1 space-y-1 max-sm:basis-full">
        <p className="text-body text-text-primary wrap-anywhere">Waiting: {heldForPersonWords(name, mayWork)}</p>
        <p className="text-small text-text-muted">
          {mayWork
            ? `It was held while they couldn’t. ${canReassign ? 'Keep it for them, or choose someone else in For.' : 'One of the project’s admins keeps it for them, or chooses someone else.'}`
            : `No agent starts it until ${canReassign ? 'you choose who it is for, in For' : 'one of the project’s admins chooses who it is for'}.`}
        </p>
      </div>
      {mayWork && canReassign && <Button variant="secondary" className="max-w-full" disabled={busy} onClick={() => void choose(userId)}><span className="truncate">Keep it for {name}</span></Button>}
      {dialog}
    </section>
  )
}
