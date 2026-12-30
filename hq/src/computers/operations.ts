/** A project's Computers page and the organisation's settings for them, as the browser reads and changes them. */
import { HttpError, prisma } from 'wasp/server'
import { COMPUTER_METHODS, type ComputerNoRoom } from '@agenthix/core'
import { administersProject, isProjectMember, mayWorkInProject, NOTHING_CHANGED, requireMayWorkInProject, requireProjectMember } from '../projects/membership'
import { requireId } from '../projects/requireId'
import { requireRole } from '../server/identity/requireRole'
import { usernames } from '../projects/onBehalfOfOperations'
import { requireConversationReader } from '../conversations/readingRule'
import { siteChannelRegistry } from '../sites/channel'
import type { AppEntryForm } from '../relays'
import { environmentsForComputers } from '../secrets/environments'
import { openApp } from './apps'
import * as line from './line'
import { shownComputers, type ShownApp, type ShownComputer } from './shown'
import { computerSettings, computerSettingsProblem, type ComputerSettings } from './settings'

type Ctx = { user?: { id: string } | null }
type OfProject = { projectId: string }
type OfComputer = { id: string }

const ENDED_SHOWN_MS = 24 * 60 * 60_000
const ENDED_SHOWN = 5

export type { ShownComputer }
export type EndedComputer = { id: string; at: Date; why: string | null; by: string | null; saved: { folder: string; branch: string }[]; gaveUpWork: boolean }
/** `environments`: those a new one may have; with several, whoever starts it picks. */
export type ProjectComputers = { on: boolean; most: number; mayWork: boolean; mayEndAnyway: boolean; environments: string[]; computers: ShownComputer[]; ended: EndedComputer[] }

function userOf(context: Ctx): string {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return context.user.id
}

export const getProjectComputers = async ({ projectId }: OfProject, context: Ctx): Promise<ProjectComputers> => {
  const me = userOf(context)
  requireId(projectId, 'project')
  await requireProjectMember(projectId, me, "Seeing this project's Computers")
  const settings = await computerSettings()
  const [rows, over, project, admin] = await Promise.all([
    prisma.computer.findMany({ where: { projectId, state: { in: line.NOT_ENDED } }, orderBy: [{ askedAt: 'asc' }, { id: 'asc' }] }),
    prisma.computer.findMany({ where: { projectId, state: 'ENDED', endedAt: { gt: new Date(Date.now() - ENDED_SHOWN_MS) } }, orderBy: { endedAt: 'desc' }, take: ENDED_SHOWN }),
    prisma.project.findUnique({ where: { id: projectId }, select: { closedAt: true } }),
    administersProject(projectId, me),
  ])
  const people = await usernames(over.flatMap(r => (r.endedByUserId ? [r.endedByUserId] : [])))
  return {
    on: settings.on,
    most: settings.perProject,
    mayWork: !project?.closedAt,
    mayEndAnyway: admin,
    environments: await environmentsForComputers({ type: 'project', id: projectId }),
    computers: await shownComputers(rows, settings),
    ended: over.map(c => ({
      id: c.id, at: c.endedAt!, why: c.endedWhy, by: c.endedByUserId ? people.get(c.endedByUserId) ?? null : null, saved: (c.savedAs ?? []) as EndedComputer['saved'],
      // What was being saved as an admin chose so may have been saved after all.
      gaveUpWork: c.endAnyway && !c.savedAt,
    })),
  }
}

/** The Computer a conversation's agents have, or a task's: null when they have none. For the line in the conversation. */
export type ConversationComputer = { projectKey: string; mayWork: boolean; computer: ShownComputer; apps: ShownApp[] } | null

export const getConversationComputer = async ({ conversationId }: { conversationId: string }, context: Ctx): Promise<ConversationComputer> => {
  const me = userOf(context)
  requireId(conversationId, 'conversation')
  const { taskId } = await requireConversationReader(conversationId, me)
  const session = { OR: [{ conversationId }, ...(taskId ? [{ taskId }] : [])] }
  const use = await prisma.computerUse.findFirst({
    where: { session, computer: { state: { in: line.NOT_ENDED } } },
    orderBy: { joinedAt: 'desc' }, include: { computer: { include: { project: { select: { key: true, closedAt: true } } } } },
  })
  if (!use) return null
  const { project, ...row } = use.computer
  // Reading a conversation is not being in its project.
  if (!(await isProjectMember(row.projectId, me))) return null
  const [computer] = await shownComputers([row], await computerSettings())
  // An app is of the session that offered it, and the work here may be in several.
  const here = new Set((await prisma.computerUse.findMany({ where: { computerId: row.id, session }, select: { sessionId: true } })).map(u => u.sessionId))
  return { projectKey: project.key, mayWork: !project.closedAt && await mayWorkInProject(row.projectId, me), computer: computer!, apps: computer!.apps.filter(a => a.sessionId !== null && here.has(a.sessionId)) }
}

/** What its site says before anyone asks for one; `unknown` while the site does not answer. */
export type ComputersHere = 'yes' | ComputerNoRoom | 'unknown'

export const getComputersHere = async ({ projectId }: OfProject, context: Ctx): Promise<{ here: ComputersHere }> => {
  requireId(projectId, 'project')
  await requireProjectMember(projectId, userOf(context), "Seeing this project's Computers")
  const project = await prisma.project.findUnique({ where: { id: projectId }, select: { executionSite: { select: { siteId: true } } } })
  if (!project?.executionSite) return { here: 'none' }
  const answer = await siteChannelRegistry.request(project.executionSite.siteId, COMPUTER_METHODS.room, { memoryGb: (await computerSettings()).memoryGb }, 5_000).catch(() => null)
  return { here: !answer ? 'unknown' : answer.room ? 'yes' : answer.why }
}

export const startComputer = async ({ projectId, environment }: OfProject & { environment?: string }, context: Ctx): Promise<{ id: string }> => {
  const me = userOf(context)
  requireId(projectId, 'project')
  await requireMayWorkInProject(projectId, me, 'Starting a Computer')
  const answer = await line.askForComputer({ projectId, forUserId: me, ...(typeof environment === 'string' && environment ? { environment } : {}) })
  if (answer.kind === 'refused' || answer.kind === 'whichEnvironment') throw new HttpError(409, `${answer.why} Nothing was started.`)
  if (answer.kind === 'atLimit') throw new HttpError(409, 'This project has as many Computers as it may. Nothing was started.')
  return { id: answer.computer.id }
}

async function projectOf(id: string): Promise<string> {
  requireId(id, 'Computer')
  const row = await prisma.computer.findUnique({ where: { id }, select: { projectId: true } })
  if (!row) throw new HttpError(404, 'This Computer is not there any more.')
  return row.projectId
}
const refuseUnless = (done: boolean, why: string) => {
  if (!done) throw new HttpError(409, `${why} ${NOTHING_CHANGED}`)
}

export const keepComputer = async ({ id }: OfComputer, context: Ctx): Promise<void> => {
  await requireMayWorkInProject(await projectOf(id), userOf(context), 'Keeping a Computer')
  refuseUnless(await line.keepComputer(id), 'It is already being released.')
}

/** Everyone who works in the project may: it is shared, and what it holds is saved first. */
export const releaseComputer = async ({ id }: OfComputer, context: Ctx): Promise<void> => {
  const me = userOf(context)
  await requireMayWorkInProject(await projectOf(id), me, 'Releasing a Computer')
  refuseUnless(await line.releaseComputer(id, 'released', me), 'It is already being released, or has ended.')
}

/** Its admins, in a closed project too: a Computer that can't save its work would otherwise stay for good. */
export const releaseComputerAnyway = async ({ id }: OfComputer, context: Ctx): Promise<void> => {
  const me = userOf(context)
  if (!(await administersProject(await projectOf(id), me))) throw new HttpError(403, `Releasing a Computer without its work requires being an admin of this project. ${NOTHING_CHANGED}`)
  refuseUnless(await line.releaseAnyway(id, me), 'Its work has been saved, or it has ended.')
}

/** Whoever may see the project's Computers may look at what runs there. */
export const openComputerApp = async ({ appId }: { appId: string }, context: Ctx): Promise<AppEntryForm> => {
  const me = userOf(context)
  requireId(appId, 'app')
  const app = await prisma.computerApp.findUnique({ where: { id: appId }, select: { computer: { select: { projectId: true } } } })
  if (!app) throw new HttpError(404, `This preview is not there any more. ${NOTHING_CHANGED}`)
  await requireProjectMember(app.computer.projectId, me, "Opening an app on this project's Computer")
  return openApp(appId, me)
}

export const getComputerSettings = async (_args: unknown, context: Ctx): Promise<ComputerSettings> => {
  userOf(context)
  return computerSettings()
}

export const updateComputerSettings = async (args: ComputerSettings, context: Ctx): Promise<ComputerSettings> => {
  await requireRole(context, 'ADMIN', "Changing the organisation's Computers")
  const problem = computerSettingsProblem(args)
  if (problem) throw new HttpError(400, problem)
  const data = { computersOn: args.on, computersPerProject: args.perProject, computersIdleMinutes: args.idleMinutes, computersMemoryGb: args.memoryGb }
  const existing = await prisma.org.findFirst({ select: { id: true } })
  if (existing) await prisma.org.update({ where: { id: existing.id }, data })
  else await prisma.org.create({ data: { name: 'My Organisation', ...data } })
  return computerSettings()
}
