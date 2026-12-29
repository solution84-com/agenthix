/**
 * A project's Computers as records: asking for one, its place in its site's line, and letting one go. The line is first
 * in, first out over every project of the site, passing over a project that has as many as it may. What the site is
 * asked, and when, is `turns.ts`.
 */
import { prisma } from 'wasp/server'
import type { Computer, ComputerState } from '@prisma/client'
import { NOTHING_STARTS_WHEN_CLOSED } from '../projects/closedProject'
import { environmentsForComputers } from '../secrets/environments'
import { computerSettings } from './settings'
import { nudgeComputers } from './nudge'

/** Has a machine on its site, or may have. */
export const ON_SITE: ComputerState[] = ['STARTING', 'RUNNING', 'ENDING']
/** Counts toward its project's limit. */
export const NOT_ENDED: ComputerState[] = ['WAITING', ...ON_SITE]

export const COMPUTER_ENDS = ['released', 'withdrawn', 'idle', 'lost', 'cannotRun', 'tooSmall', 'turnedOff', 'projectClosed', 'siteTooOld', 'machineLeaves'] as const
export type ComputerEnd = (typeof COMPUTER_ENDS)[number]

export const COMPUTERS_ARE_OFF = 'Computers are off in this organisation. An organisation admin can turn them on.'

export type Asked =
  | { kind: 'asked'; computer: Computer }
  /** The project has as many as it may: these, which its agents may join. */
  | { kind: 'atLimit'; computers: Computer[] }
  | { kind: 'refused'; why: string }
  /** Computers may have several environments, and none of them, or one they may not have, was named. */
  | { kind: 'whichEnvironment'; environments: string[]; why: string }

/** Asks for one more. Who may ask is the caller's to check. */
export async function askForComputer(ask: { projectId: string; forUserId: string; byAgentId?: string | null; environment?: string }): Promise<Asked> {
  const settings = await computerSettings()
  if (!settings.on) return { kind: 'refused', why: COMPUTERS_ARE_OFF }
  const environments = await environmentsForComputers({ type: 'project', id: ask.projectId })
  const environment = ask.environment ?? (environments.length === 1 ? environments[0]! : null)
  if (environment === null ? environments.length > 1 : !environments.includes(environment)) {
    const theirs = environments.length ? `They may have ${environments.join(' or ')}.` : 'They may have none: a project admin turns one on in the Vault.'
    return { kind: 'whichEnvironment', environments, why: environment === null ? `Say which environment's secrets and variables it has. ${theirs}` : `This project's Computers may not have the environment ${environment}. ${theirs}` }
  }
  const answer = await prisma.$transaction(async (tx): Promise<Asked> => {
    // Two asked at once would both find the last place free.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`computers:${ask.projectId}`}, 0))`
    const project = await tx.project.findUnique({ where: { id: ask.projectId }, select: { executionSiteId: true, closedAt: true } })
    if (project?.closedAt) return { kind: 'refused', why: NOTHING_STARTS_WHEN_CLOSED }
    if (!project?.executionSiteId) return { kind: 'refused', why: 'A Computer belongs to a project with files of its own, and this one has none.' }
    const there = await tx.computer.findMany({ where: { projectId: ask.projectId, state: { in: NOT_ENDED } }, orderBy: [{ askedAt: 'asc' }, { id: 'asc' }] })
    if (there.length >= settings.perProject) return { kind: 'atLimit', computers: there }
    const computer = await tx.computer.create({
      data: { projectId: ask.projectId, executionSiteId: project.executionSiteId, askedForUserId: ask.forUserId, askedByAgentId: ask.byAgentId ?? null, environment },
    })
    return { kind: 'asked', computer }
  })
  if (answer.kind === 'asked') nudgeComputers()
  return answer
}

/** Its place in its site's line, from 1; null once it waits no longer. */
export async function placeInLine(computer: Pick<Computer, 'id' | 'executionSiteId'>): Promise<number | null> {
  const line = await prisma.computer.findMany({
    where: { executionSiteId: computer.executionSiteId, state: 'WAITING' }, orderBy: [{ askedAt: 'asc' }, { id: 'asc' }], select: { id: true },
  })
  return line.findIndex(c => c.id === computer.id) + 1 || null
}

/** Someone still wants it: its idle time begins again. */
export async function keepComputer(id: string): Promise<boolean> {
  return (await prisma.computer.updateMany({ where: { id, state: 'RUNNING' }, data: { lastUsedAt: new Date() } })).count > 0
}

/** Ends one whose work could not be saved, and that work with it. Who may choose so is the caller's to check. */
export async function releaseAnyway(id: string, byUserId: string): Promise<boolean> {
  const { count } = await prisma.computer.updateMany({ where: { id, state: 'ENDING', savedAt: null, saveProblem: { not: null } }, data: { endAnyway: true, endedByUserId: byUserId } })
  if (count) nudgeComputers()
  return count > 0
}

/** Whether it was still there to let go. One that waits leaves the line; one on its site ends once its work is saved (turns.ts). */
export async function releaseComputer(id: string, why: 'released' | 'idle' | 'machineLeaves', byUserId: string | null = null): Promise<boolean> {
  const now = new Date()
  const waiting = await prisma.computer.updateMany({ where: { id, state: 'WAITING' }, data: { state: 'ENDED', endedAt: now, endedWhy: 'withdrawn', endedByUserId: byUserId } })
  const there = waiting.count ? waiting : await prisma.computer.updateMany({ where: { id, state: { in: ['STARTING', 'RUNNING'] } }, data: { state: 'ENDING', endedWhy: why, endedByUserId: byUserId } })
  if (there.count) nudgeComputers()
  return there.count > 0
}
