/** Whether a task, as a client reads it, is an epic: a task of the type Epic. A task of no type yet is a task. */
export const isEpicTask = (task: { type?: { kind: string } | null }): boolean => task.type?.kind === 'EPIC'

type ListedTask = { id: string; number: number; title: string; type?: { kind: string } | null; parent?: { id?: string } | null }

/** The project's tasks offered as a parent from a short menu: its epics and initiatives, and whatever has subtasks already. */
export function parentChoices<T extends ListedTask>(tasks: readonly T[], selfId?: string): T[] {
  const parents = new Set(tasks.map(t => t.parent?.id))
  return tasks.filter(t => t.id !== selfId && (t.type?.kind === 'EPIC' || t.type?.kind === 'INITIATIVE' || parents.has(t.id)))
}
