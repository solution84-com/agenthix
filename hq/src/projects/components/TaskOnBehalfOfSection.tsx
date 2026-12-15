import { TaskFact } from '@agenthix/ui/tasks'
import { PersonProfileTrigger } from '../../people/PersonProfileCard'
import { NativeSelect } from '../../shared/components/ui/NativeSelect'
import { heldForPersonWords, useTaskPerson } from './useTaskPerson'

/**
 * Who the task is done on behalf of, and who queued it (adr-0089): plain text for anyone but a project admin, with no
 * line about it (tasks.md T3), and for a project admin, who may choose someone else, which is also how a task held because its person lost access is released. While it
 * is held nobody is shown as chosen, so choosing the same person again is a choice too.
 */
export function TaskOnBehalfOfSection({ taskId, onChanged }: {
  taskId: string
  onChanged?: () => void
}) {
  const { data, name, choose, busy, dialog } = useTaskPerson(taskId, onChanged)
  if (!data) return null
  const { onBehalfOf, queuedBy, blockedForLostAccess, canReassign, candidates } = data
  const chosen = !blockedForLostAccess && candidates.some(c => c.userId === onBehalfOf.userId)

  return (
    <TaskFact label="For">
      <div className="space-y-1.5">
        {canReassign ? (
          <NativeSelect
            size="sm"
            value={chosen ? onBehalfOf.userId : ''}
            disabled={busy}
            onChange={e => { if (e.target.value && !(chosen && e.target.value === onBehalfOf.userId)) void choose(e.target.value) }}
            aria-label="On behalf of"
          >
            {!chosen && <option value="">{name} — choose someone</option>}
            {candidates.map(c => (
              <option key={c.userId} value={c.userId}>{c.username ?? c.userId}</option>
            ))}
          </NativeSelect>
        ) : (
          <p>{name}</p>
        )}
        {blockedForLostAccess && (
          <p className="text-micro text-text-muted">
            {heldForPersonWords(name, onBehalfOf.mayWork)}. It waits until {canReassign ? 'you choose who it is for' : 'one of the project’s admins chooses who it is for'}.
          </p>
        )}
        {queuedBy && (
          <p className="text-micro text-text-muted">
            Queued by{' '}
            {queuedBy.kind === 'person'
              ? (queuedBy.person.username
                ? <PersonProfileTrigger userId={queuedBy.person.userId}>{queuedBy.person.username}</PersonProfileTrigger>
                : 'a removed person')
              : `${queuedBy.agentHandle ? `@${queuedBy.agentHandle}` : 'an agent'} during a run`}
          </p>
        )}
        {dialog}
      </div>
    </TaskFact>
  )
}
