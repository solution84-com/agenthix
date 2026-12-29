/**
 * Removes what moved projects left on the machine they came from, once a backup of their files on the new one is kept
 * elsewhere (ADR-0242, ADR-0245). Looked at with every look at the machines (homeUpkeep.ts), so a Site that stopped
 * meanwhile goes on by what its rows say.
 */
import { prisma } from '#db'
import { HOME_MOVES, type CannotLeave } from '@agenthix/core'
import { hereInCluster } from '../../agents/cluster/here'
import { Logger } from '../utils/logger'
import { homeLinks } from './homeLinks'
import { answerTo, askBackup, noLongerAsked, NotBackedUp } from './moveBackup'
import { ask } from './moveHome'
import { MOVE } from './moveSteps'
import { say, whenLeft } from './placing'

const logger = new Logger('Moving')

/** How often what a move needs is tried before the reason is told. */
export const TRIES = 2

/** `leaving`: each with when that was asked, which differs for each press. */
export type Machines = { all: readonly string[]; leaving: Readonly<Record<string, string>> }
type Row = { projectId: string; machine: string; leftOn: string }
/** `id`: what is asked now. `after`: when it may be asked again. `press`: the one that asked for a machine of it to leave, whose tries are counted. */
type Asked = { machine: string; leftOn: string; press: string | null; id: string | null; times: number; after: number; why?: CannotLeave; file?: string }
const asked = new Map<string, Asked>()

/** The machine that keeps a backup of the project as it is on its new home; null while none is known to. */
async function backupOf({ projectId, machine, leftOn }: Row, { all, leaving }: Machines): Promise<string | null> {
  let its = asked.get(projectId)
  if (!its || its.machine !== machine || its.leftOn !== leftOn) asked.set(projectId, its = { machine, leftOn, press: null, id: null, times: 0, after: 0 })
  const press = leaving[leftOn] ?? leaving[machine] ?? null
  if (press && press !== its.press) Object.assign(its, { press, times: 0, after: 0 })
  const answer = its.id === null ? null : await answerTo(projectId, its.id)
  if (answer?.ok && answer.keptOn !== machine && all.includes(answer.keptOn)) return answer.keptOn
  if (answer) {
    its.id = null
    if (!answer.ok) {
      const { message, why, file } = new NotBackedUp(answer)
      its.times++
      its.why = why
      if (file) its.file = file
      else delete its.file
      its.after = its.times < TRIES ? 0 : Date.now() + HOME_MOVES.againMs
      logger.warn(`What project ${projectId} left on ${leftOn} stays there. ${message}`)
    }
  }
  if (its.id === null && Date.now() >= its.after) its.id = await askBackup({ project: projectId, from: leftOn, to: machine, when: 'arrived' })
  return null
}

/** Of a machine that is to leave: a project that keeps it from that, since it can't be backed up where it is now. */
export function keptBy(leaving: string): { why: CannotLeave; project: string; file?: string } | null {
  for (const [project, { machine, leftOn, times, why = 'backup', file }] of asked) {
    if (times >= TRIES && [machine, leftOn].includes(leaving)) return { why, project, ...(file ? { file } : {}) }
  }
  return null
}

/** `all`: the Site's machines, answering or not. */
export async function clearLeft(names: Machines): Promise<void> {
  const { all, leaving } = names
  const first = hereInCluster()!.site.machine
  const answers = (machine: string) => machine === first || homeLinks()!.ready().has(machine)
  const rows = (await prisma.projectHome.findMany({ where: { leftOn: { not: null } } })).filter((r): r is typeof r & Row => !!r.leftOn && r.leftOn !== r.machine)
  const still: Record<string, string[]> = {}
  const done = async (projectId: string) => {
    if (asked.delete(projectId)) await noLongerAsked(projectId).catch(() => {})
  }
  for (const projectId of [...asked.keys()]) if (!rows.some(r => r.projectId === projectId)) await done(projectId)
  for (const row of rows) {
    const { projectId, machine, leftOn } = row
    ;(still[leftOn] ??= []).push(projectId)
    // The only other machine there is leaves, so its files are what there is besides the project's own until it has.
    if (all.length === 2 && leftOn in leaving) {
      await done(projectId)
      continue
    }
    try {
      if (![leftOn, machine].every(answers)) continue
      const keptOn = await backupOf(row, names)
      if (!keptOn || !answers(keptOn)) continue
      const removed = await whenLeft(projectId, leftOn, async () => {
        await ask(leftOn, MOVE.leave, { projectId })
        await prisma.projectHome.updateMany({ where: { projectId, leftOn }, data: { leftOn: null } })
      })
      if (!removed) continue
      await done(projectId)
      still[leftOn] = still[leftOn]!.filter(id => id !== projectId)
      if (!still[leftOn].length) delete still[leftOn]
    } catch (err) {
      logger.warn(`What project ${projectId} left on ${leftOn} is not removed yet: ${err instanceof Error ? err.message : String(err)}`)
    }
  }
  await say({ oldCopies: still })
}
