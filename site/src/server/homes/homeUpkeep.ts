/**
 * When a project's home moves by itself (ADR-0242), looked at every minute by the Site's own process: off a machine
 * that is to leave, off one whose disk is nearly full, and off one that had no room for its own projects' runs all day.
 * One at a time in the whole Site. The numbers are core's (cluster/overflow.ts), and nobody is asked.
 */
import { prisma } from '#db'
import { DISK_ANNOTATION, HOME_MOVES, LEAVING_ANNOTATION, OVERFLOW, parseMachineDisk, type CannotLeave, type HomesPlan, type OlderCopiesReport, type OlderCopy, type StaysBecause } from '@agenthix/core'
import type { ClusterApi } from '../../agents/cluster/api'
import { hereInCluster } from '../../agents/cluster/here'
import { machinesTakingWork, type Machine } from '../../agents/cluster/overflow'
import { Logger } from '../utils/logger'
import { homeLinks, type HomeLinks } from './homeLinks'
import { homesNow } from './homes'
import { clearLeft, keptBy, TRIES, type Machines } from './leftBehind'
import { forgetAsks, inGB, NotBackedUp } from './moveBackup'
import { ask, moveHome, NotMoved } from './moveHome'
import { clearMoves, MOVE } from './moveSteps'
import { forgetLeftOutside, olderBefore, say, whenElsewhere } from './placing'

const logger = new Logger('Moving')

export type Space = { machine: string; freeBytes: number; totalBytes: number }
export type Sized = { projectId: string; bytes: number }

const keeps = (s: Space) => s.totalBytes * (OVERFLOW.diskFreePercent / 100)
/** The machine left with the most space, of those that keep enough of it. */
export function roomFor(bytes: number, spaces: readonly Space[]): string | null {
  const fits = spaces.filter(s => s.freeBytes - bytes >= keeps(s))
  return fits.sort((a, b) => b.freeBytes - a.freeBytes)[0]?.machine ?? null
}

/** Where each goes, the largest first; null when not all of them fit. */
export function placeAll(projects: readonly Sized[], spaces: readonly Space[]): { projectId: string; to: string }[] | null {
  const left = spaces.map(s => ({ ...s }))
  const placed: { projectId: string; to: string }[] = []
  for (const { projectId, bytes } of [...projects].sort((a, b) => b.bytes - a.bytes)) {
    const to = roomFor(bytes, left)
    if (!to) return null
    left.find(s => s.machine === to)!.freeBytes -= bytes
    placed.push({ projectId, to })
  }
  return placed
}

const spaceOf = ({ metadata: { name, annotations } }: Machine): Space[] => {
  const disk = parseMachineDisk(annotations?.[DISK_ANNOTATION])
  return disk ? [{ machine: name, ...disk }] : []
}

type Runs = { projectId: string; away: boolean; machine: string }[]
/** The project most of whose runs had to go elsewhere, on a machine that is overloaded, and where most of them went. */
export function overloaded(runs: Runs, homeOf: (projectId: string) => string): { projectId: string; to: string } | null {
  const by = <K extends string>(of: Runs, key: (r: Runs[number]) => K) => {
    const counts = new Map<K, number>()
    for (const r of of) counts.set(key(r), (counts.get(key(r)) ?? 0) + 1)
    return [...counts].sort((a, b) => b[1] - a[1])
  }
  for (const [home, all] of by(runs, r => homeOf(r.projectId))) {
    const away = runs.filter(r => r.away && homeOf(r.projectId) === home)
    if (all < HOME_MOVES.awayOfRuns || away.length * 100 < all * HOME_MOVES.awayPercent) continue
    const projectId = by(away, r => r.projectId)[0]![0]
    const to = by(away.filter(r => r.projectId === projectId && r.machine !== home), r => r.machine)[0]?.[0]
    if (to) return { projectId, to }
  }
  return null
}

const sizes = (machine: string, projects: readonly string[]): Promise<Sized[]> =>
  Promise.all(projects.map(async projectId => ({ projectId, bytes: await ask<number>(machine, MOVE.size, { projectId }) })))

let restUntil = 0
/** Tried in vain: left alone for as long as after a move, unless its machine is to leave. */
const tried = new Map<string, number>()

const kept = (machine: string) => Object.entries(homesNow()).filter(([, m]) => m === machine).map(([id]) => id)

async function machinesNow(api: ClusterApi, first: string, links: HomeLinks) {
  const { items: machines } = await api.call<{ items: Machine[] }>('GET', '/api/v1/nodes')
  const takeWork = new Set((await machinesTakingWork(api)).map(m => m.metadata.name))
  const answers = (machine: string) => machine === first || links.ready().has(machine)
  const others = (but: string) => machines.filter(m => m.metadata.name !== but && takeWork.has(m.metadata.name) && answers(m.metadata.name)).flatMap(spaceOf)
  return { machines, answers, others }
}

/** Where a machine's projects would go if it left now, for whoever is asked whether it should. Null when they don't all fit. */
export async function whereTheyWouldGo(machine: string): Promise<HomesPlan> {
  const [links, here] = [homeLinks(), hereInCluster()]
  if (!links || !here) throw new Error('This Site has one machine')
  const { answers, others } = await machinesNow(here.api, here.site.machine, links)
  if (!answers(machine)) throw new Error(`${machine} is not answering`)
  const sized = await sizes(machine, kept(machine))
  const placed = placeAll(sized, others(machine))
  return { fits: !!placed, projects: sized.map(({ projectId, bytes }) => ({ id: projectId, bytes, to: placed?.find(p => p.projectId === projectId)?.to ?? null })) }
}

export async function lookOnce(api: ClusterApi, first: string): Promise<void> {
  const links = homeLinks()
  if (!links) return
  const { machines, answers, others } = await machinesNow(api, first, links)
  const leaving = machines.filter(m => m.metadata.annotations?.[LEAVING_ANNOTATION] && m.metadata.name !== first)
  const names: Machines = { all: machines.map(m => m.metadata.name), leaving: Object.fromEntries(leaving.map(m => [m.metadata.name, m.metadata.annotations![LEAVING_ANNOTATION]!])) }
  await clearLeft(names)
  await keepOlderCopies(first, links)
  further = machines.map(m => m.metadata.name).filter(m => m !== first)
  if (machines.length) await forgetLeftOutside(machines.map(m => m.metadata.name))
  for (const machine of olderOn.keys()) if (!machines.some(m => m.metadata.name === machine)) olderOn.delete(machine)

  const stay: StaysBecause[] = []
  for (const machine of leaving) {
    const its = await emptyMachine(api, machine, answers, others, names)
    if (its) stay.push({ machine: machine.metadata.name, asked: machine.metadata.annotations![LEAVING_ANNOTATION]!, ...its })
    await say({ cannotLeave: stay })
  }
  if (leaving.length) return
  failures.clear()
  await say({ cannotLeave: [] })

  if (Date.now() < restUntil) return
  const again = (projectId: string) => Date.now() - (tried.get(projectId) ?? 0) >= HOME_MOVES.settleMs
  // A machine that a person asks to leave is not kept waiting by a move that nobody asked for.
  const noneLeaves = async () => !(await api.call<{ items: Machine[] }>('GET', '/api/v1/nodes')).items.some(m => m.metadata.annotations?.[LEAVING_ANNOTATION])
  const move = async (projectId: string, to: string, why: string) => {
    logger.info(`Project ${projectId} moves to ${to}: ${why}`)
    try {
      await moveHome(projectId, to, { stillWanted: noneLeaves })
      await clearLeft(names)
      restUntil = Date.now() + HOME_MOVES.settleMs
    } catch (err) {
      tried.set(projectId, Date.now())
      logger.warn(`Project ${projectId} stays where it is for now: ${err instanceof Error ? err.message : String(err)}`)
    }
  }

  const full = machines.filter(m => answers(m.metadata.name)).flatMap(spaceOf).filter(s => s.freeBytes * 100 < s.totalBytes * HOME_MOVES.diskLowPercent)
    .sort((a, b) => a.freeBytes / a.totalBytes - b.freeBytes / b.totalBytes)[0]
  if (full) {
    const spaces = others(full.machine)
    // The first machine keeps those that were there before the Site had others, which have no row.
    const its = full.machine === first ? await keptByFirst() : kept(full.machine)
    const found = spaces.length ? (await sizes(full.machine, its.filter(again))).sort((a, b) => b.bytes - a.bytes) : []
    for (const { projectId, bytes } of found) {
      const to = bytes > 0 ? roomFor(bytes, spaces) : null
      if (to) return move(projectId, to, `the disk of ${full.machine} is nearly full`)
    }
    restUntil = Date.now() + HOME_MOVES.againMs
  }

  const since = new Date(Date.now() - HOME_MOVES.overloadWithinMs)
  const rows = await prisma.agentRun.findMany({
    where: { createdAt: { gte: since }, machine: { not: null }, session: { primaryOwnerType: 'project' } },
    select: { machine: true, awayFromHome: true, session: { select: { primaryOwnerId: true } } },
  })
  const runs = rows.flatMap(r => (r.session.primaryOwnerId ? [{ projectId: r.session.primaryOwnerId, away: r.awayFromHome === true, machine: r.machine! }] : []))
  const homeOf = (id: string) => homesNow()[id] ?? first
  const over = overloaded(runs, homeOf)
  if (!over || !again(over.projectId) || !answers(homeOf(over.projectId))) return
  const [size] = await sizes(homeOf(over.projectId), [over.projectId])
  if (roomFor(size!.bytes, others(homeOf(over.projectId)).filter(s => s.machine === over.to))) await move(over.projectId, over.to, `${homeOf(over.projectId)} had no room for its runs`)
  else restUntil = Date.now() + HOME_MOVES.againMs
}

const olderOn = new Map<string, OlderCopy[]>()
let further: string[] = []
/** For the Site's health report: the copies as of the last look, and which machines answer now. */
export const olderCopiesNow = (): OlderCopiesReport => ({
  on: [...olderOn].filter(([, copies]) => copies.length).map(([machine, copies]) => ({ machine, projectIds: [...new Set(copies.map(c => c.project))] })),
  silent: further.filter(m => !homeLinks()?.ready().has(m)),
})
/** What a machine has of projects that are kept elsewhere is set aside, and said to the host service. A silent machine's stays as it was last read. */
async function keepOlderCopies(first: string, links: HomeLinks): Promise<void> {
  for (const machine of [first, ...links.ready().keys()]) {
    const not = (err: unknown) => logger.warn(`What ${machine} has of projects that are kept elsewhere is not all set aside: ${err instanceof Error ? err.message : String(err)}`)
    try {
      for (const projectId of await ask<string[]>(machine, MOVE.list, {})) {
        // One that can't be keeps none of the others from it.
        if ((homesNow()[projectId] ?? first) !== machine) await whenElsewhere(projectId, machine, () => ask(machine, MOVE.setAside, { projectId })).catch(not)
      }
      olderOn.set(machine, await ask<OlderCopy[]>(machine, MOVE.older, {}))
    } catch (err) {
      not(err)
    }
  }
  await say({ older: Object.fromEntries([...olderOn].filter(([, copies]) => copies.length)) })
}

async function keptByFirst(): Promise<string[]> {
  const { site: { machine: first } } = hereInCluster()!
  const homes = homesNow()
  return (await ask<string[]>(first, MOVE.list, {})).filter(id => (homes[id] ?? first) === first)
}

type Why = { why: CannotLeave; file?: string }
type Failed = Why & { times: number }
/** Of the machines that are to leave, by when that was asked and which project. */
const failures = new Map<string, Failed>()

/** A further machine's failure arrives as its words alone. */
export const whyNotMoved = (err: unknown): Why => {
  if (err instanceof NotBackedUp) return { why: err.why, ...(err.file ? { file: err.file } : {}) }
  const words = err instanceof Error ? `${(err as NodeJS.ErrnoException).code ?? ''} ${err.message}` : String(err)
  return { why: /ENOSPC|EDQUOT|no space left/i.test(words) ? 'full' : /is not the same as|did not arrive/.test(words) ? 'different' : 'failed' }
}

type Stays = Pick<StaysBecause, 'why' | 'project' | 'file'>
/** All its projects, one after another, or none when not all of them fit elsewhere. Gives why it can't be emptied. */
async function emptyMachine(api: ClusterApi, leaving: Machine, answers: (m: string) => boolean, others: (but: string) => Space[], names: Machines): Promise<Stays | null> {
  const { name, annotations } = leaving.metadata
  const asked = annotations![LEAVING_ANNOTATION]!
  const gaveUp = (): Stays | null => {
    for (const project of kept(name)) {
      const its = failures.get(`${name} ${asked} ${project}`)
      if (its && its.times >= TRIES) return { why: its.why, project, ...(its.file ? { file: its.file } : {}) }
    }
    return keptBy(name)
  }
  if (!kept(name).length) return gaveUp()
  if (!answers(name)) return { why: 'silent' }
  const already = gaveUp()
  if (already) return already
  const sized = await sizes(name, kept(name))
  const placed = placeAll(sized, others(name))
  if (!placed) {
    logger.warn(`${name} can't leave: the other machines have no room for its projects, which need ${inGB(sized.reduce((sum, p) => sum + p.bytes, 0))}`)
    return { why: 'room' }
  }
  const stillLeaving = async () => (await api.call<{ items: Machine[] }>('GET', '/api/v1/nodes')).items.some(m => m.metadata.name === name && m.metadata.annotations?.[LEAVING_ANNOTATION] === asked)
  for (const { projectId, to } of placed) {
    if (!(await stillLeaving())) return null
    try {
      await moveHome(projectId, to, { stillWanted: stillLeaving, stopsWork: true })
      await clearLeft(names)
    } catch (err) {
      // Looked at again in a minute, with what is there then.
      logger.warn(`Project ${projectId} has not left ${name} yet: ${err instanceof Error ? err.message : String(err)}`)
      // One that something still works on is waited for.
      if (err instanceof NotMoved) continue
      const key = `${name} ${asked} ${projectId}`
      failures.set(key, { times: (failures.get(key)?.times ?? 0) + 1, ...whyNotMoved(err) })
    }
  }
  return gaveUp()
}

/** Gives what ends it. */
export async function startHomeUpkeep(lookMs: number = HOME_MOVES.lookMs): Promise<() => void> {
  const { api, site: { machine: first } } = hereInCluster()!
  await clearMoves()
  await forgetAsks()
  for (const [machine, copies] of Object.entries(olderBefore())) olderOn.set(machine, copies)
  let stopped = false
  let timer: NodeJS.Timeout
  const next = () => {
    void lookOnce(api, first)
      .catch(err => logger.warn(`Whether a project should move could not be told: ${err instanceof Error ? err.message : String(err)}`))
      .finally(() => { if (!stopped) timer = setTimeout(next, lookMs) })
  }
  timer = setTimeout(next, lookMs)
  return () => { stopped = true; clearTimeout(timer) }
}
