import { getTaskWorkedOnBy, useQuery } from 'wasp/client/operations'
import { TaskFact } from '@agenthix/ui/tasks'
import { retryUnlessDenied } from '../../place/retryUnlessDenied'

/** Who has worked on the task (Home and Questions spec, O5); nothing until somebody has, or for who doesn't see its work. */
export function WorkedOnByFact({ taskId }: { taskId: string }) {
  const { data } = useQuery(getTaskWorkedOnBy, { taskId }, { retry: retryUnlessDenied })
  if (!data?.length) return null
  return (
    <TaskFact label="Worked on by">
      <p className="wrap-anywhere">{data.map(name => name.replace(/, for (.*)$/, ' (for $1)')).join(', ')}</p>
    </TaskFact>
  )
}
