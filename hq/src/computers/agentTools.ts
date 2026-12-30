/**
 * The agent's tools for its project's Computers, as hq answers them: for the calling run only, whose project and person
 * come from its signed capability. Whether an agent may ask at all is the tool's permission, Ask unless changed.
 */
import { prisma } from 'wasp/server'
import type { Computer } from '@prisma/client'
import { COMPUTER_IN_USE, COMPUTER_TOOL_NAMES, computerFolder, type AgentComputer, type ComputerInUse, type ListComputersResult, type PreviewComputerAppResult, type ReleaseComputerResult, type StartComputerResult } from '@agenthix/core'
import { ControlPlaneError, type CallerContext } from '../server/controlplane/types'
import { personOfRun } from '../server/controlplane/runOnBehalfOf'
import { requireRunPersonWorks } from '../server/controlplane/runStanding'
import * as siteRuntimeStore from '../sessions/siteRuntimeStore'
import { livePreviewsHaveAnAddress } from '../relays'
import { offerApp } from './apps'
import { mayUseComputer } from './approval'
import { askForComputer, COMPUTERS_ARE_OFF, NOT_ENDED, placeInLine, releaseComputer } from './line'
import { computerSettings } from './settings'
import { computerOf, joinComputer, usedNow, waitsNoLonger, workOf, type User } from './uses'

type Calling = User & { projectId: string }

/** The calling run: this capability's own, still going, in a project its person works in. */
async function calling(ctx: CallerContext, runId: string | undefined, tool: string): Promise<Calling> {
  if (ctx.kind !== 'run') throw new ControlPlaneError('forbidden', `${tool} is for an agent's run`)
  if (!runId) throw new ControlPlaneError('invalid', `${tool} needs the run it is called from, which this site did not say`)
  const { claims } = ctx
  const run = await siteRuntimeStore.getRun(claims.siteId, runId)
  if (!run || run.sessionId !== claims.sessionId || (run.taskId ?? null) !== (claims.taskId ?? null)) {
    throw new ControlPlaneError('forbidden', `${tool} names a run that is not this one`)
  }
  if (run.status !== 'RUNNING' && run.status !== 'PENDING') throw new ControlPlaneError('invalid', 'This run has already ended')
  if (claims.projectId === null) throw new ControlPlaneError('invalid', 'A Computer belongs to a project, and this conversation is in none. Nothing was changed.')
  await requireRunPersonWorks(ctx, tool)
  const person = await personOfRun(claims)
  if (!person) throw new ControlPlaneError('forbidden', `${tool}: this run is on behalf of no one`)
  return { projectId: claims.projectId, person, agentId: claims.agentId, sessionId: claims.sessionId, may: await mayUseComputer(claims, run) }
}

const STATES: Record<Exclude<Computer['state'], 'ENDED'>, AgentComputer['state']> = { WAITING: 'waiting', STARTING: 'starting', RUNNING: 'running', ENDING: 'ending' }

async function shown(rows: Computer[]): Promise<AgentComputer[]> {
  return Promise.all(rows.flatMap(row => (row.state === 'ENDED' ? [] : [{ row, state: STATES[row.state] }])).map(async ({ row, state }) => {
    const place = state === 'waiting' ? await placeInLine(row) : null
    return { id: row.id, state, ...(place ? { place } : {}), ...(row.environment ? { environment: row.environment } : {}) }
  }))
}

export async function listComputersOp(ctx: CallerContext, args: { runId?: string }): Promise<ListComputersResult> {
  const { projectId } = await calling(ctx, args.runId, COMPUTER_TOOL_NAMES.list)
  const rows = await prisma.computer.findMany({ where: { projectId, state: { in: NOT_ENDED } }, orderBy: [{ askedAt: 'asc' }, { id: 'asc' }] })
  return { computers: await shown(rows), most: (await computerSettings()).perProject }
}

const usable = (row: Computer) => row.state === 'WAITING' || row.state === 'STARTING' || row.state === 'RUNNING'

/** What it has already, one the project has, or a new one: it is shared, so an agent that says nothing gets no second. */
async function pick(at: Calling, wanted: string | undefined, environment: string | undefined): Promise<Computer | { computers: Computer[]; note: string }> {
  if (wanted && wanted !== NEW) {
    const row = await prisma.computer.findFirst({ where: { id: wanted, projectId: at.projectId } })
    if (!row || !usable(row)) throw new ControlPlaneError('not_found', 'There is no such Computer in this project, or it is being released. list_computers says which there are.')
    return row
  }
  if (!wanted) {
    const mine = await computerOf(at, at.projectId)
    if (mine && usable(mine)) return mine
    const theirs = await prisma.computer.findMany({ where: { projectId: at.projectId, state: { in: ['RUNNING', 'STARTING', 'WAITING'] } }, orderBy: [{ askedAt: 'asc' }, { id: 'asc' }] })
    if (theirs[0]) return theirs.find(c => c.state === 'RUNNING') ?? theirs[0]
  }
  const answer = await askForComputer({ projectId: at.projectId, forUserId: at.person, byAgentId: at.agentId, ...(environment ? { environment } : {}) })
  if (answer.kind === 'refused' || answer.kind === 'whichEnvironment') throw new ControlPlaneError('invalid', `${answer.why} Nothing was started.`)
  if (answer.kind === 'asked') return answer.computer
  // Another asked at the same moment, and theirs is as good.
  const there = answer.computers.find(usable)
  if (!wanted && there) return there
  return { computers: answer.computers, note: there ? 'This project has as many Computers as it may. They are shared, so join one of these. Nothing was started.' : 'This project has as many Computers as it may, and it is being released. Ask again in a minute.' }
}

const NEW = 'new'
const SEE_IT = ` For people to see an app that runs there, leave its server running and call ${COMPUTER_TOOL_NAMES.preview} with its port: an address such as localhost opens for nobody but you.`
const WHEN: Record<AgentComputer['state'], string> = {
  running: 'It is running.',
  starting: 'It is starting, which takes a minute or two. Go on: the computer_ tools wait for it.',
  waiting: 'It starts when its Site has room; agents\' runs go first. Do what does not need it meanwhile.',
  ending: 'It is being released.',
}

const NO_ENVIRONMENT = 'It has none of the project\'s secrets or variables: a project admin says in the Vault which environment Computers may use.'

export async function startComputerOp(ctx: CallerContext, args: { computer?: string; environment?: string; runId?: string }): Promise<StartComputerResult> {
  const at = await calling(ctx, args.runId, COMPUTER_TOOL_NAMES.start)
  const { on } = await computerSettings()
  if (!on) throw new ControlPlaneError('invalid', `${COMPUTERS_ARE_OFF} Nothing was started.`)
  // The site asks a person before it lets the call through; this holds whatever the site does.
  if (at.may.state === 'never' || (at.may.state === 'ask' && !at.may.approvedAt)) {
    throw new ControlPlaneError('forbidden', 'No person has approved a Computer for this run. Say what you need it for, and ask again in your next turn. Nothing was started.')
  }
  const picked = await pick(at, args.computer?.trim() || undefined, args.environment?.trim() || undefined)
  if (!('id' in picked)) return { joined: false, computers: await shown(picked.computers), note: picked.note }
  await joinComputer(picked, at)
  const [computer] = await shown([picked])
  const work = await workOf(at.sessionId, at.projectId, at.agentId)
  return {
    joined: true, computer: computer!, folder: computerFolder(work), branch: work.branch,
    note: `${WHEN[computer!.state]} ${picked.environment ? `Every command there has the variables and secrets of the environment ${picked.environment}.` : NO_ENVIRONMENT} Your folder there has the project's repositories on your branch; the folders beside it are other people's work. What you do on it is not in your files here. Commit there, and push with "git push agenthix HEAD": that is how your work comes back, and a person merges it. When it is released, what is not pushed is pushed first, files you have not committed too; what is outside those repositories, or ignored by Git, is lost.${livePreviewsHaveAnAddress() ? SEE_IT : ''}`,
  }
}

/** For the site, before each thing an agent does on its Computer. */
export async function computerInUseOp(ctx: CallerContext, args: { runId?: string }): Promise<ComputerInUse> {
  const at = await calling(ctx, args.runId, 'Working on a Computer')
  const row = await computerOf(at, at.projectId)
  if (!row || row.state === 'ENDED' || row.projectId !== at.projectId) {
    await waitsNoLonger(at.sessionId)
    return { computerId: null }
  }
  await usedNow(row, at)
  const place = row.state === 'WAITING' ? await placeInLine(row) : null
  return { computerId: row.id, state: STATES[row.state], ...(place ? { place } : {}), work: await workOf(at.sessionId, at.projectId, at.agentId) }
}

export async function releaseComputerOp(ctx: CallerContext, args: { id: string; runId?: string }): Promise<ReleaseComputerResult> {
  const { projectId, person, sessionId } = await calling(ctx, args.runId, COMPUTER_TOOL_NAMES.release)
  const row = await prisma.computer.findFirst({ where: { id: args.id, projectId } })
  if (!row) throw new ControlPlaneError('not_found', 'There is no such Computer in this project')
  await waitsNoLonger(sessionId, row.id)
  const released = await releaseComputer(row.id, 'released', person)
  return { released, note: released ? 'It is being released. What it holds that is not pushed yet is pushed first.' : 'It had already ended, or was ending.' }
}

export async function previewComputerAppOp(ctx: CallerContext, args: { port: string; runId?: string }): Promise<PreviewComputerAppResult> {
  return offerApp(await calling(ctx, args.runId, COMPUTER_TOOL_NAMES.preview), args.port)
}

/** The registry's entries (`server/controlplane/operations.ts`), by tool name. */
export const COMPUTER_TOOL_OPERATIONS = {
  list_computers: listComputersOp,
  start_computer: startComputerOp,
  release_computer: releaseComputerOp,
  preview_computer_app: previewComputerAppOp,
  [COMPUTER_IN_USE]: computerInUseOp,
}
