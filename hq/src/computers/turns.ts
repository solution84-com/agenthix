/**
 * Bringing hq's Computers and a site's into step, then giving the next in line its turn. One pass over a site at a time:
 * first what the site has against what hq holds, then those nobody uses and what hq wants
 * ended, each once it has saved its work, then the line, until the site is full.
 */
import { randomBytes } from 'node:crypto'
import { prisma } from 'wasp/server'
import type { Computer, Prisma } from '@prisma/client'
import { COMPUTER_METHODS, type ComputerMemoryGb, type ComputerNoRoom, type ComputerOf, type ComputerOnSite, type ComputerSaveResult, type ComputerStartResult } from '@agenthix/core'
import { ChannelRequestFailed, siteChannelRegistry } from '../sites/channel'
import { METHOD_TOO_NEW_CODE } from '../sites/channel/methodSince'
import { Logger } from '../server/utils/logger'
import { NOT_ENDED, ON_SITE, releaseComputer, type ComputerEnd } from './line'
import { nudgeComputers, setComputersWake } from './nudge'
import { tellOfComputers } from './notices'
import { toRelease } from './idle'
import { computerSettings, TOLD_BEFORE_MS } from './settings'
import { shortOfMemory } from './shortOfMemory'
import { sha256 } from './computerApi'
import { deletedOn, endedOn, sitesToEndOn } from './deleted'
import { leftRunning, secretHashOf, takenBack } from './takeBack'
import { hqRestoredFrom } from '../sites/restoreReconcile'

const logger = new Logger('Computers')
const PASS_MS = 10_000
/** A site was asked to start one and lists none by then: it goes back to its place in the line. */
const UNHEARD_MS = 2 * 60_000
/** A Close that fails opens the project again (projects/closeProject.ts), and what ended by then would be lost for nothing. */
const CLOSED_MS = 60_000
/** Longer than the site itself waits for a Computer to save its work. */
const SAVE_MS = 13 * 60_000
const SAVE_AGAIN_MS = 2 * 60_000
const closedForGood = () => new Date(Date.now() - CLOSED_MS)

export type SiteAsk = {
  online(siteId: string): boolean
  start(siteId: string, computerId: string, ticket: string, of: ComputerOf, memoryGb: ComputerMemoryGb): Promise<ComputerStartResult>
  list(siteId: string): Promise<ComputerOnSite[]>
  save(siteId: string, computerId: string): Promise<ComputerSaveResult>
  end(siteId: string, computerId: string): Promise<void>
}
const channel: SiteAsk = {
  online: siteId => siteChannelRegistry.isOnline(siteId),
  start: (siteId, computerId, ticket, of, memoryGb) => siteChannelRegistry.request(siteId, COMPUTER_METHODS.start, { computerId, ticket, of, memoryGb }, 60_000),
  list: async siteId => (await siteChannelRegistry.request(siteId, COMPUTER_METHODS.list, {})).computers,
  save: (siteId, computerId) => siteChannelRegistry.request(siteId, COMPUTER_METHODS.save, { computerId }, SAVE_MS),
  end: async (siteId, computerId) => { await siteChannelRegistry.request(siteId, COMPUTER_METHODS.end, { computerId }) },
}

const ENDED_FOR: Record<Exclude<ComputerNoRoom, 'full' | 'memory'>, ComputerEnd> = { none: 'cannotRun', small: 'tooSmall' }
const failedWith = (err: unknown) => (err instanceof ChannelRequestFailed ? err.code : null)

/** From one of `from`, or nothing: another hand may have moved it since it was read. */
const move = async (id: string, from: Computer['state'][], data: Prisma.ComputerUpdateManyMutationInput) => (await prisma.computer.updateMany({ where: { id, state: { in: from } }, data })).count > 0
const ended = (id: string, from: Computer['state'][], endedWhy?: ComputerEnd) => move(id, from, { state: 'ENDED', endedAt: new Date(), ...(endedWhy ? { endedWhy } : {}) })

/** One that was ending is lost only where it held work that was never saved. */
const lostWork = (row: Computer): ComputerEnd | undefined => (row.state === 'ENDING' && (row.savedAt || row.endAnyway || !row.secretHash) ? undefined : 'lost')

/** What the site has against what hq holds. */
async function inStep(site: { id: string; siteId: string }, ask: SiteAsk): Promise<void> {
  const asked = Date.now()
  const gone = deletedOn(site.id)
  const theirs = new Map((await ask.list(site.siteId)).map(c => [c.computerId, c]))
  const ours = await prisma.computer.findMany({ where: { OR: [{ executionSiteId: site.id, state: { in: NOT_ENDED } }, { id: { in: [...theirs.keys()] } }] } })
  const held = new Map(ours.map(c => [c.id, c]))
  const unknown: ComputerOnSite[] = []
  for (const c of theirs.values()) {
    const row = held.get(c.computerId)
    if (!row && c.state !== 'ended' && !gone.includes(c.computerId)) {
      if (!(await takenBack(site, c))) unknown.push(c)
      continue
    }
    // Its project was deleted, or it was given up here while the site could not be asked.
    if (!row || row.state === 'ENDED' || row.executionSiteId !== site.id) await ask.end(site.siteId, c.computerId)
    else if (c.state === 'ended') {
      await ask.end(site.siteId, c.computerId)
      await ended(row.id, ['STARTING', 'RUNNING', 'ENDING'], lostWork(row))
    } else {
      // A restored hq may have it as it was before it entered, and without this it would end unsaved.
      const secretHash = secretHashOf(c)
      if (secretHash && secretHash !== row.secretHash) await prisma.computer.update({ where: { id: row.id }, data: { secretHash, ticketHash: null } })
      // The answer to its start may never have arrived.
      if (row.state === 'WAITING') await move(row.id, ['WAITING'], { state: 'STARTING', startingAt: new Date(), machine: c.machine })
      if (c.state === 'running') await move(row.id, ['STARTING'], { state: 'RUNNING', startedAt: new Date(), lastUsedAt: new Date(), machine: c.machine })
    }
  }
  if (!(await leftRunning(site, unknown))) for (const c of unknown) await ask.end(site.siteId, c.computerId)
  endedOn(site.id, gone)
  for (const row of ours) {
    if (theirs.has(row.id)) continue
    if (row.state === 'RUNNING') await ended(row.id, ['RUNNING'], 'lost')
    if (row.state === 'ENDING') await ended(row.id, ['ENDING'], lostWork(row))
    if (row.state === 'STARTING' && asked - (row.startingAt?.getTime() ?? 0) > UNHEARD_MS) await move(row.id, ['STARTING'], { state: 'WAITING', machine: null })
  }
}

async function endThoseAsked(site: { id: string; siteId: string }, ask: SiteAsk): Promise<void> {
  await prisma.computer.updateMany({
    where: { executionSiteId: site.id, state: { in: ['STARTING', 'RUNNING'] }, project: { closedAt: { lt: closedForGood() } } },
    data: { state: 'ENDING', endedWhy: 'projectClosed' satisfies ComputerEnd },
  })
  for (const row of await prisma.computer.findMany({ where: { executionSiteId: site.id, state: 'ENDING' } })) {
    // One that never entered has nothing of the project's.
    if (row.savedAt || row.endAnyway || !row.secretHash) {
      await ask.end(site.siteId, row.id)
      await ended(row.id, ['ENDING'])
    } else if (Date.now() - (row.saveTriedAt?.getTime() ?? 0) > SAVE_AGAIN_MS) void saveFirst(site.siteId, row.id, ask)
  }
}

const saving = new Set<string>()
/** Apart from the pass, which it could hold up for minutes. The next pass ends it, or asks again later. */
async function saveFirst(siteId: string, id: string, ask: SiteAsk): Promise<void> {
  if (saving.has(id)) return
  saving.add(id)
  const said = await ask.save(siteId, id).catch((err: unknown) => (failedWith(err) === 'disconnected' ? null : { saved: false as const, branches: [], why: 'Its site did not answer.' }))
  try {
    if (said) {
      const savedAs = said.branches.length ? { savedAs: said.branches as Prisma.InputJsonValue } : {}
      const how = said.saved ? { savedAt: new Date(), saveProblem: null } : { saveTriedAt: new Date(), saveProblem: said.why }
      await prisma.computer.updateMany({ where: { id, state: 'ENDING' }, data: { ...how, ...savedAs } })
      if (!said.saved) logger.warn(`Computer ${id} could not save its work: ${said.why}`)
    }
  } catch (err) {
    logger.error(`what Computer ${id} saved was not kept`, err)
  } finally {
    saving.delete(id)
  }
  if (said?.saved) nudgeComputers()
}

async function endTheUnused(site: { id: string }): Promise<void> {
  const { idleMinutes } = await computerSettings()
  // A restored hq knows of no use since its backup: the time begins again.
  const restored = new Date(hqRestoredFrom() ?? NaN)
  if (!Number.isNaN(restored.getTime())) await prisma.computer.updateMany({ where: { executionSiteId: site.id, state: 'RUNNING', lastUsedAt: { lte: restored } }, data: { lastUsedAt: new Date() } })
  const unused = await prisma.computer.findMany({
    where: { executionSiteId: site.id, state: 'RUNNING', lastUsedAt: { lt: new Date(Date.now() - idleMinutes * 60_000 + TOLD_BEFORE_MS) } }, select: { id: true, executionSiteId: true, lastUsedAt: true },
  })
  for (const id of toRelease(site.id, unused, idleMinutes)) await releaseComputer(id, 'idle')
}

/** Answers which one its site has too little memory for. */
async function nextInLine(site: { id: string; siteId: string }, ask: SiteAsk): Promise<string | undefined> {
  const settings = await computerSettings()
  const line = await prisma.computer.findMany({
    where: { executionSiteId: site.id, state: 'WAITING' }, orderBy: [{ askedAt: 'asc' }, { id: 'asc' }], include: { project: { select: { name: true, closedAt: true } } },
  })
  for (const row of line) {
    if (!settings.on) {
      await ended(row.id, ['WAITING'], 'turnedOff')
      continue
    }
    if (row.project.closedAt) {
      if (row.project.closedAt < closedForGood()) await ended(row.id, ['WAITING'], 'projectClosed')
      continue
    }
    // The limit may have been lowered since it was asked for.
    if (await prisma.computer.count({ where: { projectId: row.projectId, state: { in: ON_SITE } } }) >= settings.perProject) continue
    // Each start is a new machine, which enters by itself.
    const ticket = randomBytes(32).toString('base64url')
    if (!(await move(row.id, ['WAITING'], { state: 'STARTING', startingAt: new Date(), ticketHash: sha256(ticket), secretHash: null }))) continue
    let answer: ComputerStartResult
    try {
      answer = await ask.start(site.siteId, row.id, ticket, { projectId: row.projectId, projectName: row.project.name, forUserId: row.askedForUserId, environment: row.environment }, settings.memoryGb)
    } catch (err) {
      if (failedWith(err) === METHOD_TOO_NEW_CODE) {
        await ended(row.id, ['STARTING'], 'siteTooOld')
        continue
      }
      // Unanswered, it may be starting all the same: the site's list says so at a later pass. Any other is a refusal.
      if (!['timeout', 'disconnected'].includes(failedWith(err) ?? '')) await move(row.id, ['STARTING'], { state: 'WAITING' })
      throw err
    }
    if (answer.started) await move(row.id, ['STARTING', 'ENDING'], { machine: answer.machine })
    else if (answer.why !== 'full' && answer.why !== 'memory') await ended(row.id, ['STARTING'], ENDED_FOR[answer.why])
    else {
      await move(row.id, ['STARTING'], { state: 'WAITING' })
      return answer.why === 'memory' ? row.id : undefined
    }
  }
}

/** A revoked site is never asked again: what ran there is lost to hq, and what waits for it would wait for good. */
async function endOnRevokedSites(): Promise<void> {
  const executionSite = { status: 'REVOKED' as const }
  await prisma.computer.updateMany({ where: { executionSite, state: 'WAITING' }, data: { state: 'ENDED', endedAt: new Date(), endedWhy: 'cannotRun' satisfies ComputerEnd } })
  for (const row of await prisma.computer.findMany({ where: { executionSite, state: { in: ON_SITE } } })) await ended(row.id, ON_SITE, lostWork(row))
}

/** One pass over every site that has any Computer, or whose line has. */
export async function computersPass(ask: SiteAsk = channel): Promise<void> {
  await endOnRevokedSites()
  const rows = await prisma.computer.findMany({ where: { state: { in: NOT_ENDED } }, distinct: ['executionSiteId'], select: { executionSite: { select: { id: true, siteId: true } } } })
  const alsoOn = sitesToEndOn().filter(id => !rows.some(r => r.executionSite.id === id))
  const more = alsoOn.length ? await prisma.executionSite.findMany({ where: { id: { in: alsoOn } }, select: { id: true, siteId: true } }) : []
  await Promise.all([...rows.map(r => r.executionSite), ...more].map(async (site) => {
    if (ask.online(site.siteId)) await siteInStep(site, ask)
    else shortOfMemory.delete(site.id)
  }))
  await tellOfComputers()
}

const under = new Map<string, Promise<void>>()
/** One at a time for a site; one that fails is said and tried again at the next. */
export function siteInStep(site: { id: string; siteId: string }, ask: SiteAsk = channel): Promise<void> {
  const mine = under.get(site.id) ?? (async () => {
    for (const step of [inStep, endTheUnused, endThoseAsked]) await step(site, ask)
    return nextInLine(site, ask)
  })().catch((err: unknown) => {
    // Nothing to be in step with: its line is answered as it is asked.
    if (failedWith(err) === METHOD_TOO_NEW_CODE) return nextInLine(site, ask).catch(() => undefined)
    logger.warn(`site ${site.siteId}: its Computers were not looked at: ${err instanceof Error ? err.message : String(err)}`)
    return undefined
  }).then((short) => {
    if (short) shortOfMemory.set(site.id, short)
    else shortOfMemory.delete(site.id)
  }).finally(() => under.delete(site.id))
  under.set(site.id, mine)
  return mine
}

/** A site that is back may have Computers whose rows ended while it was away. */
export async function onSiteConnected(siteId: string): Promise<void> {
  const site = await prisma.executionSite.findFirst({ where: { siteId, status: { not: 'REVOKED' } }, select: { id: true, siteId: true } })
  if (site) await siteInStep(site)
}

export function watchComputers(): void {
  let going: Promise<void> | null = null
  let again = false
  const pass = () => {
    if (going) {
      again = true
      return
    }
    going = computersPass().catch(err => logger.error('looking at the Computers failed', err)).finally(() => {
      going = null
      if (again) {
        again = false
        pass()
      }
    })
  }
  setComputersWake(pass)
  setInterval(pass, PASS_MS).unref()
}
