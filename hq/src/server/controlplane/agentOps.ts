/**
 * Agent and project operations — control-plane service layer (hq/site split
 * spec §7.2, plan 5b-2 task 4). See taskOps.ts's header for the shared
 * conventions.
 */
import { HttpError, prisma } from 'wasp/server'
import { CLAUDE_SDK_RUNTIME, type ProjectAccessLevel } from '@agenthix/core'
import { DEFAULT_MODEL } from '../../agents/models'
import { ControlPlaneError, callerUserId, type CallerContext } from './types'
import { requireRoleFloor } from './authorize'
import { asControlPlane } from './asControlPlane'
import { projectsListedToRun } from './runProjectScope'
import { freshRecipe, pictureContextFor, saveRecipePicture } from '../../pictures/service'
import { takePictureSave } from '../../pictures/saveLimit'
import { listAgents, createAgent } from '../../agents/agentService'
import { INVALID_AGENT_HANDLE_MESSAGE, isValidAgentHandle } from '../../agents/agentHandle'
import { createProject } from '../../projects/projectService'
import { requireDefaultExecutionSiteId } from '../../sites/localSite'
import { requireMayCreateProjectIn } from '../../spaces/projectCreateGate'
import { ensureGeneralSpace } from '../../spaces/defaultSpaces'

// ── list_agents ───────────────────────────────────────────────────────────────

export async function listAgentsOp(_ctx: CallerContext, _args: unknown) {
  const agents = await listAgents()
  return {
    agents: agents.map(a => ({
      agentId: a.id, name: a.name, handle: a.handle,
      // Deprecated, kept so an older caller still reads: the resolver decides a model and a runtime, not the agent.
      runtime: CLAUDE_SDK_RUNTIME, defaultModel: DEFAULT_MODEL, isKernel: a.isKernel,
    })),
    source: 'local',
  }
}

// ── create_agent ──────────────────────────────────────────────────────────────

interface CreateAgentArgs {
  name: string
  role: string
  responsibilities: string
  handle?: string
}

// No blanket try/catch-and-wrap here (plan 5b-2 task 5 review, I3): createAgent
// has no domain error type worth translating, so a failure (e.g. a handle
// collision) propagates uncaught rather than forwarding err.message into a
// 400 body — dataApi.ts's generic catch turns it into an opaque 500 instead.
export async function createAgentOp(ctx: CallerContext, args: CreateAgentArgs) {
  await requireRoleFloor(ctx, 'create_agent')
  // The service refuses it too, but with an HttpError that dataApi.ts would turn
  // into an opaque 500; an agent sending a bad handle should learn why.
  if (args.handle !== undefined && !isValidAgentHandle(args.handle)) {
    throw new ControlPlaneError('invalid', INVALID_AGENT_HANDLE_MESSAGE)
  }
  const agent = await createAgent({ name: args.name, role: args.role, responsibilities: args.responsibilities, handle: args.handle, createdById: callerUserId(ctx) })
  return { success: true, agentId: agent.id, handle: agent.handle, message: `Agent '${args.name}' created`, source: 'local' }
}

// ── generate_agent_picture (target agentId is a deliberate argument — it's a
// target, not self-identity; the ADMIN floor is the guard, not identity pinning).
// It names an agent and nothing else: the owner is always { kind: 'agent' }, so no
// argument reaches a person's, a team's or the organisation's picture. ──

interface GenerateAgentPictureArgs {
  agentId: string
  imageType: 'avatar' | 'cover'
  recipe?: unknown
}

export async function generateAgentPictureOp(ctx: CallerContext, args: GenerateAgentPictureArgs) {
  await requireRoleFloor(ctx, 'generate_agent_picture')
  if (args.imageType !== 'avatar' && args.imageType !== 'cover') throw new ControlPlaneError('invalid', 'imageType is avatar or cover')
  if (typeof args.agentId !== 'string' || args.agentId === '') throw new ControlPlaneError('invalid', 'Name the agent')
  const owner = { kind: 'agent', id: args.agentId } as const
  const subject = await pictureContextFor(owner)
  if (!subject) throw new ControlPlaneError('not_found', 'There is no such agent')
  if (!(await takePictureSave(callerUserId(ctx)))) {
    throw new ControlPlaneError('unavailable', 'Too many pictures saved in the last minute; try again in a minute')
  }
  const recipe = args.recipe ?? (await freshRecipe(owner, args.imageType, subject))
  try {
    const saved = await saveRecipePicture(owner, args.imageType, recipe)
    return { success: true, agentId: args.agentId, imageType: args.imageType, url: saved.url, recipe: saved.recipe }
  } catch (err) {
    // The service's refusals are HttpErrors, which dataApi.ts would answer as an opaque 500; an agent should learn why.
    if (err instanceof HttpError && err.statusCode === 400) {
      throw new ControlPlaneError('invalid', 'That recipe cannot be made: its style, parts or colours are not ones this agent may use')
    }
    if (err instanceof HttpError && err.statusCode === 404) throw new ControlPlaneError('not_found', 'There is no such agent')
    throw err
  }
}

// ── list_projects ─────────────────────────────────────────────────────────────

export async function listProjectsOp(ctx: CallerContext, _args: unknown) {
  // Narrowed like the browser's `getProjects`: those the run's person is in,
  // and of them only what the run's boundary reaches.
  const { where, seesWork } = await projectsListedToRun(ctx, 'list_projects')
  const projects = await prisma.project.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    include: { space: { select: { id: true, key: true, name: true, kind: true } } },
  })
  const withWork = await seesWork(projects.map(p => p.id))
  return {
    projects: projects.map(p => ({
      projectId: p.id, key: p.key, name: p.name,
      description: p.description, defaultAgentId: withWork.has(p.id) ? p.defaultAgentId : null,
      // Its team space, as list_spaces names it to anyone; a person's own space is never named (it has no key to show).
      space: p.space.kind === 'TEAM' ? { spaceId: p.space.id, key: p.space.key, name: p.space.name } : null,
    })),
    source: 'local',
  }
}

// ── create_project ────────────────────────────────────────────────────────────

interface CreateProjectArgs {
  name: string
  description?: string
  defaultAgentId?: string
  /** Its key, by hq's key rule (2–6 letters); made from its name when left out. */
  key?: string
  /** The team space it goes in, by key or id (list_spaces lists them); General when left out (spaces spec S26a). */
  spaceId?: string
  /** Who can see its tasks; only its people when left out (owner's walk, 4 Dec), so a project an agent makes is not everyone's to see. */
  access?: ProjectAccessLevel
}

/** A space named by its id or its key; one named by neither is passed on as given, for the gate to refuse. */
async function spaceIdOf(given: string): Promise<string> {
  const found = await prisma.space.findFirst({ where: { OR: [{ id: given }, { key: given.toLowerCase() }] }, select: { id: true } })
  return found?.id ?? given
}

/** The space gate's refusals are HttpErrors, which dataApi.ts would answer as an opaque 500; the caller should learn why. */
async function mayCreateIn(spaceId: string, userId: string) {
  try {
    return await requireMayCreateProjectIn(spaceId, userId)
  } catch (err) {
    if (err instanceof HttpError && err.statusCode === 403) throw new ControlPlaneError('forbidden', err.message)
    if (err instanceof HttpError && err.statusCode === 400) throw new ControlPlaneError('invalid', err.message)
    throw err
  }
}

/**
 * As the New project action does it (spaces spec S7, S9): only the space's admins create there, an org admin too only
 * once appointed one, and the person behind the call becomes its first admin. The role floor has already refused a
 * call with no person behind it.
 */
export async function createProjectOp(ctx: CallerContext, args: CreateProjectArgs) {
  await requireRoleFloor(ctx, 'create_project')
  // The one person both checked and made its first admin; a turn that answers no one is refused here.
  const userId = callerUserId(ctx)
  if (args.access !== undefined && !(['PRIVATE', 'SPACE', 'OPEN'] as unknown[]).includes(args.access)) {
    throw new ControlPlaneError('invalid', 'create_project: access is PRIVATE, SPACE or OPEN. Nothing was changed.')
  }
  const named = typeof args.spaceId === 'string' ? args.spaceId.trim() : ''
  const space = await mayCreateIn(named ? await spaceIdOf(named) : await ensureGeneralSpace(), userId)
  // A project's workspace is real bytes on one machine's disk, so it must
  // name a site. An agent has no picker to offer, so it gets the space's
  // default site while that one is available, else hq's default one — and
  // with no site connected the call fails before anything is written.
  const spaceSite = space.defaultSiteId
    ? await prisma.executionSite.findUnique({ where: { id: space.defaultSiteId }, select: { id: true, status: true } })
    : null
  const executionSiteId = spaceSite && spaceSite.status !== 'REVOKED' ? spaceSite.id : await requireDefaultExecutionSiteId()
  const project = await asControlPlane(() => createProject({
    name: args.name, description: args.description, defaultAgentId: args.defaultAgentId, key: args.key,
    executionSiteId,
    createdByUserId: userId,
    space: { id: space.id },
    accessLevel: args.access ?? 'PRIVATE',
  }))
  return { success: true, projectId: project.id, key: project.key, message: `Project '${args.name}' created`, source: 'local' }
}
