/**
 * The backup a project's move needs (ADR-0242, ADR-0245), asked for by the Site and taken by the first machine's host
 * service, which alone holds the keys. Both write in one folder of the first machine: the Site what it asks, the host
 * service what came of it. An answer is of one ask alone, by its id, so an earlier one is never taken for it.
 */
import { isClusterNode } from '../host/cluster.js'

/** Under the first machine's folder: `<project>.ask.json` and `<project>.answer.json`. */
export const MOVE_BACKUPS = 'run/move-backups'
export const moveBackupFiles = (project: string): { ask: string; answer: string } => ({ ask: `${MOVE_BACKUPS}/${project}.ask.json`, answer: `${MOVE_BACKUPS}/${project}.answer.json` })

/**
 * `ahead`: while work goes on, so that little is left for the next. `locked`: the recovery point, taken while nothing
 * works on the project. Both are of its files on `from`, and kept on another machine than `to`. `arrived`: of its files
 * on `to`, kept on another machine than `to`; what the move left on `from` goes only after it.
 */
const WHEN = ['ahead', 'locked', 'arrived'] as const
export type MoveBackupAsk = { id: string; project: string; from: string; to: string; when: (typeof WHEN)[number] }

/** `room`: no machine that may keep it has the space. `unread`: `file` can't be read. `silent`: no machine that may keep it answers. */
const WHY = ['room', 'unread', 'silent', 'failed'] as const
export type MoveBackupAnswer = { id: string } & (
  | { ok: true; at: string; keptOn: string }
  | { ok: false; why: (typeof WHY)[number]; file?: string; needsBytes?: number }
)

const PROJECT = /^[A-Za-z0-9_][A-Za-z0-9._-]*$/
const isText = (v: unknown): v is string => typeof v === 'string' && v !== ''
const read = (text: string): Record<string, unknown> | null => {
  try {
    const v = JSON.parse(text) as unknown
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export function parseMoveBackupAsk(text: string): MoveBackupAsk | null {
  const { id, project, from, to, when } = read(text) ?? {}
  const known = WHEN.find(w => w === when)
  return isText(id) && isText(project) && PROJECT.test(project) && isClusterNode(from) && isClusterNode(to) && from !== to && known ? { id, project, from, to, when: known } : null
}

export function parseMoveBackupAnswer(text: string): MoveBackupAnswer | null {
  const { id, ok, at, keptOn, why, file, needsBytes } = read(text) ?? {}
  if (!isText(id)) return null
  if (ok === true) return isText(at) && !Number.isNaN(Date.parse(at)) && isClusterNode(keptOn) ? { id, ok, at, keptOn } : null
  if (ok !== false) return null
  return { id, ok, why: WHY.find(w => w === why) ?? 'failed', ...(isText(file) ? { file } : {}), ...(typeof needsBytes === 'number' && needsBytes >= 0 ? { needsBytes } : {}) }
}
