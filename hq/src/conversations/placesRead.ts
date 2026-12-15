/**
 * What a turn's tool call read (adr-0206; the unit's collaboration safeguards, section 2): the places the call's
 * checks let it into, noted where the control plane confines a caller (server/controlplane/authorize.ts and
 * runProjectScope.ts) while the call runs inside `readingPlaces`. hq adds them to the reply's source places and to
 * the call's operation, so a reply drawn from what a tool read carries that place. Outside a call it notes nothing.
 *
 * The same notes are where a turn's call is cut to its part (the unit's collaboration spec, section 6: a turn reaches
 * only places every reader of its part can access). Run inside `withinPlaces`, a call that reaches a place outside the
 * set is refused at the check that lets it in, before it reads or changes anything there, and a list of projects is
 * narrowed to the set.
 */
import { AsyncLocalStorage } from 'node:async_hooks'
import { ControlPlaneError } from '../server/controlplane/types'
import { parsePlace, projectPlace, personPlace, tasksPlace, unionPlaces, type PlaceValue } from './sourcePlaces'
import type { ToolCallOutcome } from './contract'

const reading = new AsyncLocalStorage<Set<string>>()
const cut = new AsyncLocalStorage<ReadonlySet<string>>()

export const OUTSIDE_PART =
  'is outside what this part of the conversation may reach: not everyone reading it can access that place. Nothing was read or changed there.'

/**
 * Runs `call` held to `allowed`, the places every reader of the turn's part can access; null runs it uncut, even
 * inside an earlier cut (a turn scheduled from work a cut call left running carries that call's context). Detached
 * work the call leaves running stays held, since it carries on in the same context.
 */
export function withinPlaces<T>(allowed: ReadonlySet<string> | null, call: () => Promise<T>): Promise<T> {
  return allowed === null ? cut.exit(call) : cut.run(allowed, call)
}

/** The places the running call is held to, or null when it is not cut. */
export function placesCut(): ReadonlySet<string> | null {
  return cut.getStore() ?? null
}

function refuseOutside(place: string, what: string): void {
  const allowed = cut.getStore()
  if (allowed && !allowed.has(place)) throw new ControlPlaneError('forbidden', `${what} ${OUTSIDE_PART}`)
}

/** A list's projects, narrowed to the places the running call is held to; unchanged when it is not cut. */
export function narrowedToCut<W extends object>(where: W): W | { AND: [W, { id: { in: string[] } }] } {
  const allowed = cut.getStore()
  if (!allowed) return where
  const ids = [...allowed].map(parsePlace).flatMap(p => (p?.kind === 'project' ? [p.id] : []))
  return { AND: [where, { id: { in: ids } }] }
}

/** Runs `call`, collecting what it reads; the places come back with its result, or are dropped if it throws. */
export async function readingPlaces<T>(call: () => Promise<T>): Promise<{ result: T; read: PlaceValue[] }> {
  const read = new Set<string>()
  const result = await reading.run(read, call)
  return { result, read: unionPlaces(read) }
}

/** Whether a call is collecting now: the check that would note something can skip its work when none is. */
export function collectingPlaces(): boolean {
  return reading.getStore() !== undefined
}

/** Notes a project the call reaches; refused first when the call is cut and the project is outside it. */
export function noteProjectRead(projectId: string): void {
  refuseOutside(projectPlace(projectId), 'That project')
  reading.getStore()?.add(projectPlace(projectId))
}

/** Notes a project's tasks the call reads, and nothing of its work; refused first when the call is cut and they are outside it. */
export function noteTasksRead(projectId: string): void {
  refuseOutside(tasksPlace(projectId), "That project's tasks")
  reading.getStore()?.add(tasksPlace(projectId))
}

/** Notes a person's own space the call reads; refused first when the call is cut and the space is outside it. */
export function notePersonRead(userId: string): void {
  refuseOutside(personPlace(userId), "That person's own space")
  reading.getStore()?.add(personPlace(userId))
}

/** A conversation tool's answer with what it read through the control plane added to the places it named itself. */
export function withPlacesRead({ result, read }: { result: ToolCallOutcome; read: readonly string[] }): ToolCallOutcome {
  if (result.status !== 'done' || (read.length === 0 && !result.sourcePlaces)) return result
  return { ...result, sourcePlaces: unionPlaces(result.sourcePlaces, read) }
}
