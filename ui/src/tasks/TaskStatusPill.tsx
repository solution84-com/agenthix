import type { TaskState } from '@agenthix/core'

const PILL_COLOUR: Partial<Record<TaskState, string>> = {
  IN_PROGRESS: 'bg-status-progress-subtle text-status-progress',
  DONE: 'bg-status-done-subtle text-status-done',
}

/**
 * A task's own status as a word, coloured by the task state it is in and never by its name, which a type may choose: blue in
 * progress, green done, and a neutral chip before either. The word is always there, so the colour is never the only sign.
 */
export function TaskStatusPill({ name, state }: { name: string; state: TaskState }) {
  return <span data-testid="status-pill" title={name} className={`max-w-[9rem] shrink-0 truncate rounded-full px-2 text-micro font-medium leading-[18px] ${PILL_COLOUR[state] ?? 'bg-chip text-text-secondary'}`}>{name}</span>
}
