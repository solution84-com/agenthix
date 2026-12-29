/**
 * Chooses the machine that is to keep a new project's files (ADR-0242), as the first of them is about to be written: the
 * one with the most disk free, and among those that have about as much, the one that keeps the fewest projects. It is
 * chosen once and kept until the project's storage is removed. No person is asked, and none is told.
 *
 * The first machine keeps every project that was there before the Site had others, and any project when no other
 * machine has room and answers.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { prisma } from '#db'
import { DISK_ANNOTATION, HOMES_FILE, homesList, OVERFLOW, parseHomes, parseMachineDisk, type MovingNow, type OlderCopy, type StaysBecause } from '@agenthix/core'
import type { ClusterApi } from '../../agents/cluster/api'
import { hereInCluster, inCluster } from '../../agents/cluster/here'
import { machinesTakingWork } from '../../agents/cluster/overflow'
import { currentSwitches } from '../features/siteFeatures'
import { readRestoredNote } from '../hq/restoreReport'
import { keepOnDisk } from '../storage/keepOnDisk'
import { ownerKindDirIn } from '../storage/paths'
import { Logger } from '../utils/logger'
import { homeLinks } from './homeLinks'
import { awayHomeOf, homesNow, setHomes, type Homes, type Owner } from './homes'
import { MOVE, moveMethods } from './moveSteps'

const logger = new Logger('Placing')

/** Two machines this close in free space have about as much. */
const ABOUT = 0.9

export type Candidate = { machine: string; freeBytes: number; freePart: number; projects: number }

export function choose(candidates: readonly Candidate[]): string | null {
  const roomy = candidates.filter(c => c.freePart >= OVERFLOW.diskFreePercent / 100)
  const most = Math.max(...roomy.map(c => c.freeBytes))
  return roomy.filter(c => c.freeBytes >= most * ABOUT).sort((a, b) => a.projects - b.projects || b.freeBytes - a.freeBytes)[0]?.machine ?? null
}

async function candidates(api: ClusterApi, first: string, homes: Homes): Promise<Candidate[]> {
  const answering = homeLinks()?.ready() ?? new Map<string, number | null>()
  const keeps = (machine: string) => Object.values(homes).filter(m => m === machine).length
  return (await machinesTakingWork(api)).flatMap(({ metadata: { name, annotations } }) => {
    if (name !== first && !answering.has(name)) return []
    const disk = parseMachineDisk(annotations?.[DISK_ANNOTATION])
    return disk ? [{ machine: name, freeBytes: disk.freeBytes, freePart: disk.freeBytes / disk.totalBytes, projects: keeps(name) }] : []
  })
}

/** The projects on their way to a machine, or whose copy is not removed from one yet. */
const expected: { projectId: string; machine: string }[] = []
let cannotLeave: StaysBecause[] = []
let moving: MovingNow | null = null
/** Of the last look at the database (moveHome.ts). */
let oldCopies: Record<string, string[]> = {}
let older: Record<string, OlderCopy[]> = {}

/** What the list says, when it is known to. */
let written: string | null = null

/** Read by the host service, which takes no machine out of the Site while projects are kept there. */
async function writeHomesFile(root: string, first: string, homes: Homes, unlessSame = false): Promise<void> {
  const file = path.join(root, HOMES_FILE)
  const machines: Record<string, string[]> = {}
  for (const [project, machine] of [...Object.entries(homes), ...expected.map(e => [e.projectId, e.machine] as const)]) {
    if (machine !== first && !machines[machine]?.includes(project)) (machines[machine] ??= []).push(project)
  }
  await fs.mkdir(path.dirname(file), { recursive: true })
  // On the disk before anything is done by it: after a power cut an earlier one would name a home whose files are being removed.
  const text = homesList({ machines, cannotLeave, left: oldCopies, older, ...(moving ? { moving } : {}) })
  if (unlessSame && text === written) return
  await fs.writeFile(`${file}.new`, text, { flush: true })
  await fs.rename(`${file}.new`, file)
  await keepOnDisk(path.dirname(file))
  written = text
}

let turn: Promise<unknown> = Promise.resolve()
const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
  const next = turn.catch(() => {}).then(work)
  turn = next
  return next
}

function tell(homes: Homes): void {
  setHomes(homes)
  homeLinks()?.tellHomes(homes)
}

async function placeNow(projectId: string): Promise<void> {
  if (projectId in homesNow()) return
  const { api, site: { machine: first, root } } = hereInCluster()!
  const isThere = await fs.lstat(path.join(ownerKindDirIn(root, 'project'), projectId)).then(() => true, () => false)
  let [machine, listed] = [first, false]
  if (!isThere) {
    machine = choose(await candidates(api, first, homesNow())) ?? first
    if (machine !== first) {
      await writeHomesFile(root, first, { ...homesNow(), [projectId]: machine })
      listed = true
      // The host service closes a machine to new work before it reads the file, so one of the two sees the other.
      if (!(await machinesTakingWork(api)).some(m => m.metadata.name === machine)) machine = first
    }
    // It may have files of the project from before they were given up, which would be the project's own again: they are set aside.
    if (machine !== first) {
      await homeLinks()!.request(machine, MOVE.firstHome, { projectId }, currentSwitches()).catch((err: unknown) => {
        logger.warn(`Project ${projectId} is kept on the first machine, since ${machine} could not be asked: ${err instanceof Error ? err.message : String(err)}`)
        machine = first
      })
    }
  }
  await prisma.projectHome.create({ data: { projectId, machine } })
  tell({ ...homesNow(), [projectId]: machine })
  if (listed && machine === first) await keepHomesFile()
  if (machine !== first) logger.info(`Project ${projectId} is kept on ${machine}`)
}

/** The machine after the first that keeps this owner's files, chosen now for a project that has none. */
export async function placed(owner: Owner | null): Promise<string | null> {
  if (owner?.ownerType === 'project' && inCluster() && homeLinks() && !(owner.ownerId in homesNow())) await inTurn(() => placeNow(owner.ownerId))
  return awayHomeOf(owner)
}

/** What a deleted project left on a machine that doesn't answer is there as an older copy, once it does. */
async function removeLeft(projectId: string, on: string): Promise<void> {
  // The first machine's would count as the project's own without its row, so that stays when this fails.
  if (on === hereInCluster()!.site.machine) return void await moveMethods[MOVE.leave]!({ projectId })
  await homeLinks()!.request(on, MOVE.leave, { projectId }, currentSwitches()).catch((err: unknown) => {
    logger.warn(`What the deleted project ${projectId} left on ${on} stays there: ${err instanceof Error ? err.message : String(err)}`)
  })
}

/** Once all of its storage is gone. `deleted`: the project itself is, so what a move left of it goes too. */
export const forgetHome = (projectId: string, deleted = false): Promise<void> => inTurn(async () => {
  if (!(projectId in homesNow())) return
  const row = deleted ? await prisma.projectHome.findUnique({ where: { projectId } }) : null
  if (row?.leftOn && row.leftOn !== row.machine) await removeLeft(projectId, row.leftOn)
  const { [projectId]: _gone, ...left } = homesNow()
  await prisma.projectHome.deleteMany({ where: { projectId } })
  tell(left)
  await keepHomesFile()
})

/**
 * Before anything of a project is copied to `machine`. Gives what says that it is there, or won't come. `move`: the move, for
 * one; in one write with the machine, both ways, since the list would otherwise say for a moment that it is there already.
 */
export async function expecting(projectId: string, machine: string, move: MovingNow | null = null): Promise<() => Promise<void>> {
  const its = { projectId, machine }
  const no = () => {
    if (expected.includes(its)) expected.splice(expected.indexOf(its), 1)
    if (move) moving = null
  }
  await inTurn(async () => {
    expected.push(its)
    if (move) moving = move
    await keepHomesFile().catch((err: unknown) => { no(); throw err })
  })
  return () => inTurn(async () => {
    no()
    await keepHomesFile()
  })
}

/** Its files are whole on `machine`, and nothing is asked of them just now (moveHome.ts). `leftOn`: which machine has the same, to be removed. */
export const homeIsNow = (projectId: string, machine: string, leftOn: string | null): Promise<void> => inTurn(async () => {
  // Not known to be written is not known to be unwritten, so it is written until it is: the project waits meanwhile.
  while (!(await prisma.projectHome.upsert({ where: { projectId }, create: { projectId, machine, leftOn }, update: { machine, leftOn } }).then(() => true, (err: unknown) => {
    logger.warn(`The new home of project ${projectId} is not written down yet: ${String(err)}`)
    return false
  }))) await new Promise(resolve => setTimeout(resolve, 1_000))
  tell({ ...homesNow(), [projectId]: machine })
  oldCopies = Object.fromEntries(Object.entries(oldCopies).map(([at, ids]) => [at, ids.filter(id => id !== projectId)] as const).filter(([, ids]) => ids.length))
  if (leftOn) oldCopies[leftOn] = [...(oldCopies[leftOn] ?? []), projectId]
  await keepHomesFile()
})

/**
 * Runs `work` when the project's files on `machine` are neither its own, nor on their way there, nor what a finished move
 * left to be removed. Its row is read again for it, and no home is chosen or changed until `work` is done.
 */
export const whenElsewhere = (projectId: string, machine: string, work: () => Promise<unknown>): Promise<void> => inTurn(async () => {
  if (expected.some(e => e.projectId === projectId)) return
  const row = await prisma.projectHome.findUnique({ where: { projectId } })
  const home = row?.machine ?? hereInCluster()!.site.machine
  if (home !== machine && row?.leftOn !== machine) await work()
})

/**
 * Runs `work`, and gives true, when `on` still has what a finished move of the project left. Its row is read again for it,
 * as above. A project on its way anywhere is let be: it may be coming back there.
 */
export const whenLeft = (projectId: string, on: string, work: () => Promise<unknown>): Promise<boolean> => inTurn(async () => {
  if (expected.some(e => e.projectId === projectId)) return false
  const row = await prisma.projectHome.findUnique({ where: { projectId } })
  if (row?.leftOn !== on || row.machine === on) return false
  await work()
  return true
})

/** What was left on machines that are no longer the Site's: should one come back, or its name, what it has is kept. */
export const forgetLeftOutside = (machines: readonly string[]): Promise<void> => inTurn(async () => {
  await prisma.projectHome.updateMany({ where: { leftOn: { notIn: [...machines] } }, data: { leftOn: null } })
})

/** Which restore the rows were last looked over after. */
const SEEN = 'run/restore-seen'
/**
 * After a restore, what the rows say was left somewhere may be a project's own files since. It is forgotten once, so that
 * nothing is removed by it: those machines' copies are kept as older ones.
 */
async function forgetLeftBeforeRestore(root: string): Promise<void> {
  const restored = (await readRestoredNote(root))?.takenAt
  const seen = path.join(root, SEEN)
  if (!restored || (await fs.readFile(seen, 'utf8').catch(() => null)) === restored) return
  await prisma.projectHome.updateMany({ where: { leftOn: { not: null } }, data: { leftOn: null } })
  await fs.mkdir(path.dirname(seen), { recursive: true })
  await fs.writeFile(seen, restored)
}

/** As the list had them when the Site stopped: of a machine that is silent now, nothing else is known. */
export const olderBefore = (): Record<string, OlderCopy[]> => older

/** Before the list is first written: the Site may have stopped before what a project left was removed. */
export async function loadOldCopies(): Promise<void> {
  const { root } = hereInCluster()!.site
  await forgetLeftBeforeRestore(root)
  older = parseHomes(await fs.readFile(path.join(root, HOMES_FILE), 'utf8').catch(() => ''))?.older ?? {}
  oldCopies = {}
  for (const { projectId, machine, leftOn } of await prisma.projectHome.findMany({ where: { leftOn: { not: null } } })) {
    if (leftOn && leftOn !== machine) (oldCopies[leftOn] ??= []).push(projectId)
  }
}

/** The list as it should be now: a Site that stopped part way may have left a machine on it that keeps nothing. */
export async function keepHomesFile(): Promise<void> {
  const { site: { machine: first, root } } = hereInCluster()!
  await writeHomesFile(root, first, homesNow())
}

type Said = { cannotLeave: StaysBecause[]; moving: MovingNow | null; oldCopies: Record<string, string[]>; older: Record<string, OlderCopy[]> }
/** What the host service is told of the machines that are to leave, beside where the projects are. Written when the list doesn't say so yet, also when an earlier change could not be. */
export const say = (what: Partial<Said>): Promise<void> => inTurn(async () => {
  ;({ cannotLeave, moving, oldCopies, older } = { cannotLeave, moving, oldCopies, older, ...what })
  const { site: { machine: first, root } } = hereInCluster()!
  await writeHomesFile(root, first, homesNow(), true)
})
