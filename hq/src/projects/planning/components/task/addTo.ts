/**
 * What a task is added to where it is made: the task above it (tasks.md T8 to T10), a milestone (roadmap.md RD10b), or
 * neither, under No milestone on the roadmap (RD7a). One box, one search and one form serve all three.
 */
import type { NewTaskProject } from '../../../newTask/NewTaskDetails'
import type { TypeWanted } from '../../../newTask/newTaskState'

export interface ParentTask { id: string; key: string; title: string; type: { name: string; kind: string } | null; project: NewTaskProject }
export interface DueFor { id: string; name: string; project: NewTaskProject }

/** `start`: the project a new one starts in, where that isn't where it is added. None under No milestone by date, so the box asks. */
export type AddTo = { kind: 'parent'; task: ParentTask } | { kind: 'milestone'; milestone: DueFor; start?: NewTaskProject } | { kind: 'none'; start?: NewTaskProject }

/** What the box, and its name to a screen reader, say. */
export const addWords = (to: AddTo): string => (to.kind === 'parent' ? 'Add a subtask' : to.kind === 'milestone' ? 'Add a task' : 'Add an epic')
/** The project a new one starts in, if the person plans there. */
export const homeOf = (to: AddTo): NewTaskProject | undefined => (to.kind === 'parent' ? to.task.project : to.start ?? (to.kind === 'milestone' ? to.milestone.project : undefined))
/** A milestone's are the big pieces of it, since those are what the roadmap draws. */
export const EPIC: TypeWanted = { kind: 'EPIC', name: 'Epic' }
export const INITIATIVE: TypeWanted = { kind: 'INITIATIVE', name: 'Initiative' }
