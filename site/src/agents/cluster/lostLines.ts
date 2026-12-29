/**
 * The connection to a command in a container crosses the network of a Site's machines, so it can be lost while the
 * command goes on (ADR-0242). What waited on it can't have it back, and starts again in a new container. The old one
 * must have ended by then: two agents would work on the same files. A container started again keeps its name, so what
 * is known here is known of its pod, by Kubernetes' own id for it.
 */
import { Logger } from '../../server/utils/logger'
import type { ClusterApi } from './api'
import { podPath, type Pod } from './containers'

const logger = new Logger('LostLines')

const ANSWER_MS = 10_000

/** A connection to a command that runs on. `check`: one that doesn't answer is ended, and so known to be lost. */
type Line = { check(): Promise<void> }

const podOf = new Map<string, string>()
const lines = new Map<string, Set<Line>>()
const lostAt = new Map<string, number>()
const givenUp = new Set<string>()

/** Told whenever the cluster says that a container runs, which is before anything is run in it. */
export const podSeen = (container: string, pod: string): void => { podOf.set(container, pod) }
export const podNow = (container: string): string | null => podOf.get(container) ?? null

/** Returns what to call once the command has ended. */
export function lineOpened(pod: string, line: Line): () => void {
  const its = lines.get(pod) ?? new Set()
  lines.set(pod, its.add(line))
  return () => { if (its.delete(line) && !its.size) lines.delete(pod) }
}

export function lineLost(container: string, pod: string, why: string): void {
  logger.warn(`The connection to ${container} was lost: ${why}`)
  lostAt.set(pod, Date.now())
}

export const lineLostSince = (pod: string | null, since: number): boolean => !!pod && (givenUp.has(pod) || (lostAt.get(pod) ?? 0) >= since)

/** False when it was given up before. */
export const giveUpPod = (pod: string): boolean => !givenUp.has(pod) && !!givenUp.add(pod)

/** Ends each connection to it that doesn't answer. Null when there is none. */
export const checkLines = (pod: string | null): Promise<unknown> | null => {
  const its = pod && lines.get(pod)
  return its ? Promise.all([...its].map(l => l.check())) : null
}

/** Whether what failed in the pod failed because a connection to it was lost, and not because the container ended. */
export async function lostTouch(api: ClusterApi, container: string, pod: string, since: number): Promise<boolean> {
  if (givenUp.has(pod)) return true
  await checkLines(pod)
  if (!lineLostSince(pod, since)) return false
  const now = await api.call<Pod>('GET', podPath(container), { timeoutMs: ANSWER_MS }).catch(() => null)
  return !(now?.metadata.uid === pod && (now.status?.phase === 'Failed' || now.status?.phase === 'Succeeded'))
}
