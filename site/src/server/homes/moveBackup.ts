/**
 * Asks the first machine's host service, which alone holds the keys, for the backups that a project's move needs, and
 * reads what came of them (core's cluster/moveBackups.ts). In the Site's own process, one ask of a project at a time.
 */
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { MOVE_BACKUPS, moveBackupFiles, parseMoveBackupAnswer, type CannotLeave, type MoveBackupAnswer, type MoveBackupAsk } from '@agenthix/core'
import { hereInCluster } from '../../agents/cluster/here'

const inRoot = (at: string) => path.join(hereInCluster()!.site.root, at)

export class NotBackedUp extends Error {
  readonly why: CannotLeave
  readonly file?: string
  constructor(answer: Extract<MoveBackupAnswer, { ok: false }> | null) {
    super(!answer ? 'Its backup was not made in time' : answer.why === 'room'
      ? `No machine has room for its backup${answer.needsBytes === undefined ? '' : `, which needs ${inGB(answer.needsBytes)}`}`
      : answer.why === 'unread' ? `It could not be backed up: ${answer.file ?? 'one of its files'} can't be read`
        : answer.why === 'silent' ? 'It could not be backed up: no machine that may keep its backup answers' : 'It could not be backed up')
    this.why = answer?.why === 'room' ? 'backupRoom' : 'backup'
    if (answer?.file) this.file = answer.file
  }
}

export const inGB = (bytes: number): string => `${(bytes / 1e9).toFixed(1)} GB`

/** Gives the id that its answer will have. */
export async function askBackup(what: Omit<MoveBackupAsk, 'id'>): Promise<string> {
  const ask: MoveBackupAsk = { id: randomUUID(), ...what }
  const file = inRoot(moveBackupFiles(what.project).ask)
  await fs.mkdir(path.dirname(file), { recursive: true })
  await fs.writeFile(`${file}.new`, JSON.stringify(ask))
  await fs.rename(`${file}.new`, file)
  return ask.id
}

/** Null while there is none. */
export async function answerTo(project: string, id: string): Promise<MoveBackupAnswer | null> {
  const answer = parseMoveBackupAnswer(await fs.readFile(inRoot(moveBackupFiles(project).answer), 'utf8').catch(() => ''))
  return answer?.id === id ? answer : null
}

/** What is asked no longer: the host service removes its answer. */
export const noLongerAsked = (project: string): Promise<void> => fs.rm(inRoot(moveBackupFiles(project).ask), { force: true })

/** Those of a Site that stopped, whose moves ended with it. */
export async function forgetAsks(): Promise<void> {
  for (const name of await fs.readdir(inRoot(MOVE_BACKUPS)).catch(() => [])) if (/\.ask\.json(\.new)?$/.test(name)) await fs.rm(inRoot(`${MOVE_BACKUPS}/${name}`), { force: true })
}

/** Resolves once it is there. `goOn` throws when it is no longer wanted. */
export async function backedUp(what: Omit<MoveBackupAsk, 'id'>, { withinMs, lookMs, goOn }: { withinMs: number; lookMs: number; goOn?: () => Promise<void> }): Promise<void> {
  const until = Date.now() + withinMs
  const id = await askBackup(what)
  try {
    for (;;) {
      const answer = await answerTo(what.project, id)
      if (answer?.ok) return
      if (answer || Date.now() >= until) throw new NotBackedUp(answer)
      await goOn?.()
      await new Promise(resolve => setTimeout(resolve, Math.min(lookMs, Math.max(until - Date.now(), 1))))
    }
  } finally {
    await noLongerAsked(what.project).catch(() => {})
  }
}
