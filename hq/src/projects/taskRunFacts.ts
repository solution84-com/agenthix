/**
 * What a task's runs add to its row when it is read: why its run waits, its latest run's result, and its reason in a
 * person's words. Read only for the tasks whose work the reader sees, so nobody else's answer asks for any of it.
 */
import type { RunWaitNote } from '@agenthix/core'
import { withRunWaitNotes } from '../automation/queueNotes'
import { withLatestResults } from '../server/controlplane/taskRunResults'
import { withDisplayReasons } from './taskReasonDisplay'

type Row = Parameters<typeof withRunWaitNotes>[0][number]
export type RunFacts = { runWait: RunWaitNote | null; result: string | null }

/** The rows in their order, those of `seesWork` with their runs' facts and the rest with none. */
export async function withRunFacts<T extends Row>(rows: T[], seesWork: (row: T) => boolean): Promise<Array<T & RunFacts>> {
  const seen = rows.filter(seesWork)
  const read = await withLatestResults(await withRunWaitNotes(await withDisplayReasons(seen)))
  const byId = new Map(read.map(r => [r.id, r]))
  return rows.map(r => byId.get(r.id) ?? { ...r, runWait: null, result: null })
}
