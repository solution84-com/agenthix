/**
 * The routine that writes a place's status update (the needs-you-and-status spec, S5). It is an ordinary routine of the
 * project, or of the person's own space for theirs, marked `statusOf`, so its page, its runs and its changes are any
 * routine's. There is none until a person turns it on.
 */
import { HttpError, prisma } from 'wasp/server'
import { changeRoutine, createRoutine, RoutineError } from '../automation/routines'
import { summarise } from '../automation/routineQueries'
import { capabilityWrites } from '../artefacts/caller'
import { capabilityPermissions } from '../agents/permissions/effectivePermissions'
import { runPermissions } from '../agents/overrides/agentOverrideService'
import { CLOSED_REFUSAL } from '../projects/closedProject'
import { isSpaceProject, placeStorageOf } from '../projects/personalProject'
import type { RoutineSummary } from '../shared/routineTypes'
import { standingAt } from './access'
import { placeOfOwner, type ArtefactOwner } from './holder'
import { STATUS_ROUTINE_CRON, STATUS_ROUTINE_TITLE, statusInstructions } from './statusRoutineWords'

type Ctx = { user?: { id: string } | null }

export type StatusRoutine = {
  /** The routine, on or off; null until someone turns it on. */
  routine: RoutineSummary | null
  /** Who would write it if it were turned on now; null, and why, when nobody here can. */
  writer: { id: string; name: string } | null
  noWriter: 'none' | 'readOnly' | null
  mayChange: boolean
}

/** The place asked about, and the project its routine is of: a person's own is of their space. */
async function placeAsked(args: { projectId?: string } | undefined, context: Ctx) {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const named = typeof args?.projectId === 'string'
  const owner: ArtefactOwner = named ? { kind: 'project', id: args!.projectId! } : { kind: 'person', id: userId }
  const standing = await standingAt(owner, userId)
  // A person's space has their own status update, asked for by naming no project.
  if (standing === 'none' || (named && await isSpaceProject(owner.id))) throw new HttpError(404, 'Project not found')
  const project = await prisma.project.findFirst({
    where: named ? { id: owner.id } : { personalOwnerId: userId, personalSpace: true },
    select: { id: true, defaultAgentId: true, personalOwnerId: true, personalSpace: true },
  })
  if (!project) throw new HttpError(404, 'Project not found')
  return { userId, project, statusOf: placeOfOwner(owner), kind: owner.kind, mayChange: standing === 'works' }
}

/** The project's default agent, or else the first added, of those whose runs here may change files: only they publish. */
async function writerFor(project: Awaited<ReturnType<typeof placeAsked>>['project']): Promise<Pick<StatusRoutine, 'writer' | 'noWriter'>> {
  const added = await prisma.projectAgent.findMany({
    where: { projectId: project.id }, orderBy: [{ createdAt: 'asc' }, { agentId: 'asc' }],
    select: { agent: { select: { id: true, name: true, approval: true, allowedTools: true, allowedBashPatterns: true } } },
  })
  if (added.length === 0) return { writer: null, noWriter: 'none' }
  const isDefault = (a: { id: string }) => Number(a.id === project.defaultAgentId)
  const storage = placeStorageOf(project)
  for (const agent of added.map(a => a.agent).sort((a, b) => isDefault(b) - isDefault(a))) {
    const permissions = await runPermissions(agent, { type: storage.ownerType, id: storage.ownerId })
    if (capabilityWrites(capabilityPermissions(permissions))) return { writer: { id: agent.id, name: agent.name }, noWriter: null }
  }
  return { writer: null, noWriter: 'readOnly' }
}

export const getStatusRoutine = async (args: { projectId?: string }, context: Ctx): Promise<StatusRoutine> => {
  const at = await placeAsked(args, context)
  const row = await prisma.routine.findUnique({ where: { statusOf: at.statusOf } })
  if (row) {
    const [routine] = await summarise([row], at.userId)
    return { routine: routine!, writer: null, noWriter: null, mayChange: at.mayChange }
  }
  return { routine: null, ...(await writerFor(at.project)), mayChange: at.mayChange }
}

/** Turns it on: made the first time, and on again after. Two presses at once make one. */
export const turnOnStatusRoutine = async (args: { projectId?: string; timezone: string }, context: Ctx): Promise<{ id: string }> => {
  const at = await placeAsked(args, context)
  if (!at.mayChange) throw new HttpError(403, `${CLOSED_REFUSAL} Nothing was changed.`)
  const actor = { kind: 'person', userId: at.userId } as const
  const again = async () => {
    const there = await prisma.routine.findUnique({ where: { statusOf: at.statusOf } })
    if (there && !there.enabled) await changeRoutine(there.id, { enabled: true }, actor)
    return there ? { id: there.id } : null
  }
  try {
    const there = await again()
    if (there) return there
    const { writer, noWriter } = await writerFor(at.project)
    if (!writer) {
      throw new HttpError(400, noWriter === 'none' ? 'No agent works here yet. Add one first.' : 'The agents here can only read, so none can write a page.')
    }
    const { id } = await createRoutine(at.project.id, {
      title: STATUS_ROUTINE_TITLE, agentId: writer.id, instructions: statusInstructions(at.kind), cron: STATUS_ROUTINE_CRON,
      timezone: typeof args.timezone === 'string' ? args.timezone : '', modelChoice: null, statusOf: at.statusOf,
    }, actor)
    return { id }
  } catch (err) {
    if (err instanceof RoutineError) throw new HttpError(400, err.message)
    if ((err as { code?: string } | null)?.code === 'P2002') {
      const made = await again()
      if (made) return made
    }
    throw err
  }
}
