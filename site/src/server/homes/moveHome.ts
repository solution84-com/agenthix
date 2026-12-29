/**
 * Moves a project's home to another of the Site's machines (ADR-0242): it is backed up and its folders are copied while
 * work goes on. Once it has been quiet for a minute it is locked: nothing is asked of its files while it is backed up
 * again, what changed since is copied and read back, and its home changes. That takes a few minutes. When anything goes
 * wrong before the change, the copy is thrown away and the project goes on where it was, at once.
 *
 * In the Site's own process, one at a time (homeUpkeep.ts), which also has what it left removed (leftBehind.ts).
 */
import { prisma } from '#db'
import type { ContentStream } from '../hq/content/contentStream'
import { currentSwitches } from '../features/siteFeatures'
import { reportHealthNow } from '../hq/siteHealthReport'
import { hereInCluster } from '../../agents/cluster/here'
import { Logger } from '../utils/logger'
import type { Quiet } from './atWork'
import { homeLinks, type HomeLinks } from './homeLinks'
import { homesNow } from './homes'
import { backedUp } from './moveBackup'
import { endsWork, holdNewRuns, lockProject, moveOf, type Between, type Unlock } from './moveLock'
import { intoStream, MOVE, moveMethods, receiveProject, sendProject, type Copy } from './moveSteps'
import { expecting, homeIsNow, say } from './placing'

const logger = new Logger('Moving')

export const MOVING = {
  /**
   * How long nothing may have run on a project before its home changes. A machine sees what another wrote to its disk
   * within a minute at most (NFS keeps what it knew of a file that long), and the last copy looks for what changed.
   */
  quietMs: 65_000,
  /** How often a project at work is looked at again. */
  lookMs: 15_000,
  /** How long the last requests about its files may take to end. */
  lockMs: 20_000,
  /** One that nobody asked for is given up without a quiet minute for this long, and tried again another time. */
  quietWithinMs: 60 * 60_000,
  /** What is at work on a project whose machine is to leave gets this long to finish. */
  finishMs: 10 * 60_000,
  /**
   * The backup made while work goes on waits its turn, and may be the project's first: this long, and as much more as its
   * files take at `aheadBytesPerMs`. Nobody is kept from anything by it.
   */
  aheadMs: 30 * 60_000,
  aheadBytesPerMs: 10_000,
  /** The one made while the project is locked, which has little left to do. */
  lockedBackupMs: 10 * 60_000,
  /** How often it is looked whether a backup is made. */
  answerMs: 1_000,
  /** A copy of which nothing arrived for this long is given up. */
  stalledMs: 5 * 60_000,
} as const
export type Times = { [K in keyof typeof MOVING]: number }

/** It is as it was, and can be tried again later. */
export class NotMoved extends Error {}

const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
const isFirst = (machine: string) => machine === hereInCluster()!.site.machine

/** Of the process that works for `machine`: this one, for the first. */
export async function ask<T>(machine: string, method: string, params: object): Promise<T> {
  return (await (isFirst(machine) ? moveMethods[method]!(params) : homeLinks()!.request(machine, method, params, currentSwitches()))) as T
}

type Move = Between & { projectId: string; deleted: AbortSignal }

const whenDeleted = (signal: AbortSignal) => new Promise<never>((_, reject) => {
  const no = () => reject(new NotMoved('It was deleted'))
  if (signal.aborted) no()
  else signal.addEventListener('abort', no, { once: true })
})
const failed = (stream: ContentStream) => new Promise<never>((_, reject) => { stream.once('error', reject) })

/** `stalled` fails once `moved` was not called for a while. */
function watch(stalledMs: number) {
  let last = Date.now()
  let looking: NodeJS.Timeout
  const stalled = new Promise<never>((_, reject) => {
    looking = setInterval(() => { if (Date.now() - last > stalledMs) reject(new Error('Nothing of the copy arrived for some minutes')) }, Math.min(stalledMs / 4, 5_000))
  })
  stalled.catch(() => {})
  return { stalled, moved: () => { last = Date.now() }, end: () => clearInterval(looking) }
}

/** The folders that arrived. */
async function copy(links: HomeLinks, { projectId, from, to, deleted }: Move, which: Copy, stalledMs: number): Promise<string[]> {
  const near = isFirst(from) ? null : links.open(from, MOVE.send, { projectId, ...which })
  const far = isFirst(to) ? null : links.open(to, MOVE.receive, { projectId, last: which.last })
  const { stalled, moved, end } = watch(stalledMs)
  // Left as it is at its end: ended by the loop, it would fail as one cut off, while the other machine is still writing.
  async function* arriving(stream: ContentStream) {
    for await (const part of stream.iterator({ destroyOnReturn: false })) {
      moved()
      yield part as Buffer
    }
  }
  const passOn = async (part: Buffer) => {
    await intoStream(far!)(part)
    moved()
  }
  const all = async (): Promise<string[]> => {
    if (near && !far) return receiveProject(projectId, which.last, arriving(near))
    const answer = (async () => {
      const parts: Buffer[] = []
      for await (const part of arriving(far!)) parts.push(part)
      return JSON.parse(Buffer.concat(parts).toString('utf8')) as string[]
    })()
    answer.catch(() => {})
    if (!near) await sendProject(projectId, which, passOn)
    else for await (const part of arriving(near)) await passOn(part)
    far!.end()
    return answer
  }
  try {
    return await Promise.race([all(), stalled, whenDeleted(deleted), ...[near, far].flatMap(s => (s ? [failed(s)] : []))])
  } finally {
    end()
    near?.destroy()
    far?.destroy()
  }
}

/** `stopsWork`: a person asked for its machine to leave, so what is at work on it is stopped after a while. */
export type How = { stillWanted?: () => Promise<boolean>; stopsWork?: boolean }

const mustBeWanted = async ({ stillWanted }: How, { deleted }: Move) => {
  if (deleted.aborted) throw new NotMoved('It was deleted')
  if (stillWanted && !(await stillWanted())) throw new NotMoved('It is no longer to be moved')
}

/** Resolves when nothing has run on it for a while, with what tells whether anything has since. */
async function onceQuiet(move: Move, how: How, times: Times): Promise<{ runs: string; stopped: boolean }> {
  const { projectId, from, to } = move
  const began = Date.now()
  let since = null as { at: number; runs: string } | null
  let until = null as number | null
  let stopped = false
  for (;;) {
    await mustBeWanted(how, move)
    const { busy, by, runs } = await ask<Quiet>(from, MOVE.quiet, { projectId, stopped })
    await say({ moving: { project: projectId, from, to, ...(by ? { waitsFor: by } : {}) } })
    if (how.stopsWork) {
      if (busy) until ??= Date.now() + times.finishMs
      endsWork(projectId, { from, to }, busy ? until : null)
      if (busy && Date.now() >= until!) {
        if (!stopped) logger.info(`What is still at work on project ${projectId} is stopped, since ${from} is to leave`)
        stopped = true
        await ask(from, MOVE.stop, { projectId })
      }
    }
    if (busy) since = null
    else if (since?.runs !== runs) since = { at: Date.now(), runs }
    else if (Date.now() - since.at >= times.quietMs) return { runs, stopped }
    if (!how.stopsWork && Date.now() - began > times.quietWithinMs) throw new NotMoved('Something was at work on it all along')
    await wait(busy ? times.lookMs : Math.min(times.lookMs, times.quietMs))
  }
}

/** Resolves once `to` keeps the project. `stillWanted` is asked while its work goes on, which may be long. */
export async function moveHome(projectId: string, to: string, how: How = {}, times: Times = MOVING): Promise<void> {
  const links = homeLinks()
  const here = hereInCluster()
  if (!links || !here) throw new Error('This Site has one machine')
  const from = homesNow()[projectId] ?? here.site.machine
  if (from === to) return
  // A row names one machine that something was left on, and until that is removed it may be all there is besides its files.
  const row = await prisma.projectHome.findUnique({ where: { projectId } })
  if (row?.leftOn) throw new NotMoved(`What its last move left on ${row.leftOn} is not removed yet`)
  const { deleted, done } = moveOf(projectId)
  const move = { projectId, from, to, deleted }
  const its = { project: projectId, from, to }
  // Written down before any of it is there, so the host service takes neither machine out of the Site meanwhile.
  const noLonger = await expecting(projectId, to, its).catch((err: unknown) => { done(); throw err })
  let release: (() => void) | null = null
  let lock: Unlock | null = null
  const open = () => {
    lock?.unlock()
    release?.()
    endsWork(projectId, move, null)
  }
  try {
    logger.info(`Moving project ${projectId} from ${from} to ${to}`)
    const bytes = await ask<number>(from, MOVE.size, { projectId })
    await backedUp({ ...its, when: 'ahead' }, { withinMs: times.aheadMs + bytes / times.aheadBytesPerMs, lookMs: times.answerMs, goOn: () => mustBeWanted(how, move) })
    await copy(links, move, { first: true, last: false }, times.stalledMs)
    // One that starts now would only be stopped.
    if (how.stopsWork) release = holdNewRuns(projectId)
    const { runs, stopped } = await onceQuiet(move, how, times)
    // People write files without a run, so what is left for the last copy is kept small.
    await copy(links, move, { first: false, last: false }, times.stalledMs)

    lock = await lockProject(projectId, move, times.lockMs)
    if (!lock) throw new NotMoved('Its files were in use all along')
    await say({ moving: { ...its, locked: { at: lock.since, for: 'backup' } } })
    const now = await ask<Quiet>(from, MOVE.quiet, { projectId, stopped })
    if (now.busy || now.runs !== runs) throw new NotMoved('Something ran on it just then')
    await backedUp({ ...its, when: 'locked' }, { withinMs: times.lockedBackupMs, lookMs: times.answerMs, goOn: () => mustBeWanted({}, move) })
    await say({ moving: { ...its, locked: { at: lock.since, for: 'copy' } } })
    const folders = await copy(links, move, { first: false, last: true }, times.stalledMs)
    if (!folders.includes(`projects/${projectId}`)) throw new NotMoved('It is no longer there')
    await mustBeWanted({}, move)
    await ask(to, MOVE.adopt, { projectId, folders })
    await homeIsNow(projectId, to, from)
    logger.info(`Project ${projectId} is now kept on ${to}`)
  } catch (err) {
    // Before what may take long: its files are as they were.
    open()
    // Only what was being put together there, which nothing uses.
    await ask(to, MOVE.forget, { projectId }).catch(() => {})
    throw err
  } finally {
    open()
    // hq holds the tasks that were refused meanwhile, and starts them with the next report.
    reportHealthNow()
    done()
    await ask(from, MOVE.forget, { projectId }).catch(() => {})
    // Each is taken back whether or not the list can be written just now: it is written with the next look (homeUpkeep.ts).
    await noLonger()
  }
}
