/**
 * Keeps a project's home as it is while anything is asked of its files, and asks nothing of them while the project is
 * locked: while its last backup and copy are made and its home changes, a few minutes (moveHome.ts). In the Site's own
 * process, which every request goes through (forward.ts), and in its memory alone: a Site that starts has locked nothing.
 */
import { FILES_MOVING, RUNTIME_METHODS, WORKFLOW_RUN_METHODS, type ProjectLock } from '@agenthix/core'
import { FilesNotReached } from './homeLinks'

/** What is asked about all projects at once. */
export const EVERY_PROJECT = '*'

/** hq waits fifteen seconds for most answers. */
const WAIT_MS = 10_000
/** A lock older than this takes longer than usual, so nothing is said of how long it takes. */
const USUAL_MS = 10 * 60_000
const STARTS_WORK: readonly string[] = [RUNTIME_METHODS.runDispatch, WORKFLOW_RUN_METHODS.run]

export type Between = { from: string; to: string }

const working = new Map<string, number>()
const locked = new Map<string, Between & { since: number; opened: Promise<void> }>()
const noNewRuns = new Set<string>()
const ending = new Map<string, Between & { until: number }>()

const moves = new Map<string, AbortController>()
/** Aborted once the project that moves is deleted. `done`: when its move has ended, however it did. */
export function moveOf(project: string): { deleted: AbortSignal; done: () => void } {
  const its = new AbortController()
  moves.set(project, its)
  return { deleted: its.signal, done: () => { if (moves.get(project) === its) moves.delete(project) } }
}
/** Its files are to go, so it moves nowhere: its lock ends at once, and what removes them has them. */
export const endMove = (project: string): void => moves.get(project)?.abort()

let changed = (): void => {}
/** `tell`: called when what `projectLocks` gives has changed. */
export const onLocksChanged = (tell: () => void): void => { changed = tell }

/** For the screens, which know the projects' names. */
export const projectLocks = (): ProjectLock[] => [
  ...[...locked].map(([project, { from, to, since }]) => ({ project, why: 'move' as const, from, to, since: new Date(since).toISOString() })),
  ...[...ending].filter(([project]) => !locked.has(project)).map(([project, { from, to, until }]) => ({ project, why: 'move' as const, from, to, until: new Date(until).toISOString() })),
]

/** The one that `project` waits for: the oldest, for what is asked about all of them. */
const lockOf = (project: string) => (project === EVERY_PROJECT ? [...locked.values()][0] : locked.get(project))

function refusal(project: string, since: number): FilesNotReached {
  const at = `${new Date(since).toISOString().slice(11, 16)} UTC`
  const what = project === EVERY_PROJECT
    ? `This needs the files of every project, and one is locked since ${at} while its files move to another machine.`
    : `This project is locked since ${at} while its files move to another machine.`
  return new FilesNotReached(Date.now() - since < USUAL_MS ? `${what} This usually takes a few minutes.` : what)
}

/** `project`: null for what is about no project's files. */
export async function whileKept<T>(project: string | null, method: string, work: () => Promise<T>, waitMs = WAIT_MS): Promise<T> {
  if (project === null) return work()
  const until = Date.now() + waitMs
  for (let lock = lockOf(project); lock; lock = lockOf(project)) {
    const left = until - Date.now()
    if (left <= 0) throw refusal(project, lock.since)
    await Promise.race([lock.opened, new Promise(resolve => setTimeout(resolve, left))])
  }
  if (STARTS_WORK.includes(method) && noNewRuns.has(project)) throw new FilesNotReached(FILES_MOVING)
  working.set(project, (working.get(project) ?? 0) + 1)
  try {
    return await work()
  } finally {
    const others = working.get(project)! - 1
    if (others) working.set(project, others)
    else working.delete(project)
  }
}

export type Unlock = { since: string; unlock: () => void }
/** Once nothing is asked of its files: gives what ends the lock, or null when that took too long. */
export async function lockProject(project: string, between: Between, withinMs: number): Promise<Unlock | null> {
  if (locked.has(project)) throw new Error('This project is already being moved')
  let open!: () => void
  const its = { from: between.from, to: between.to, since: Date.now(), opened: new Promise<void>(resolve => { open = resolve }) }
  locked.set(project, its)
  const unlock = () => {
    if (locked.get(project) === its) locked.delete(project)
    open()
    changed()
  }
  changed()
  while (working.has(project) || working.has(EVERY_PROJECT)) {
    if (Date.now() > its.since + withinMs) {
      unlock()
      return null
    }
    await new Promise(resolve => setTimeout(resolve, 50))
  }
  return { since: new Date(its.since).toISOString(), unlock }
}

/** Its runs are refused, which hq then holds, until what this gives is called: those that go on can come to an end. */
export function holdNewRuns(project: string): () => void {
  noNewRuns.add(project)
  return () => { noNewRuns.delete(project) }
}

/** `until`: null once nothing is at work on it. */
export function endsWork(project: string, between: Between, until: number | null): void {
  if (until === ending.get(project)?.until || (until === null && !ending.has(project))) return
  if (until === null) ending.delete(project)
  else ending.set(project, { from: between.from, to: between.to, until })
  changed()
}
