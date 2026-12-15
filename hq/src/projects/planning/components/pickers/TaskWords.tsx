import { TaskTypePill } from '@agenthix/ui/tasks'

/** A task in a list to choose from: its title, then its type, key and project, or what `after` says in its place. */
export function TaskWords({ task, after }: {
  task: { key: string; title: string; type: { name: string; kind: string } | null; project: { name: string } }
  after?: string
}) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-small font-medium text-text-primary" title={task.title}>{task.title}</span>
      <span className="mt-0.5 flex min-w-0 items-center gap-1.5 text-micro font-normal text-text-muted">
        <TaskTypePill name={task.type?.name ?? 'Task'} kind={task.type?.kind ?? 'TASK'} />
        <span className="shrink-0">{task.key}</span><span className="min-w-0 truncate">· {after ?? task.project.name}</span>
      </span>
    </span>
  )
}
