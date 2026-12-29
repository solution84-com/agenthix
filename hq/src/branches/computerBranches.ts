/**
 * Branches a Computer pushed (cluster spec, Computers section 3): the site says which they are as it lists a workspace's
 * branches, and each gets a row here the first time it is seen, so that people review, merge and delete it as any other.
 * It stands beside the branch the same work has on the Site, and is marked `fromComputer`.
 *
 * Whose work it is comes from its name, `computer/<work>`, among those that used a Computer of the project. A Computer
 * may push any other name too: such a branch is listed as a Computer's, and nobody's in particular.
 */
import { prisma } from 'wasp/server'
import type { WorkspaceBranch } from '@prisma/client'
import { BRANCH_WORK_TIMEOUT_MS, type BranchListResult, type WorkspaceRepoRef } from '@agenthix/core'
import { ON_SITE } from '../computers/line'
import { workName } from '../computers/uses'
import { lockWorkspaceNames, workOfBranch, type WorkOf } from './branchRows'
import { emitBranchChange } from './workspaceEvents'

const PREFIX = 'computer/'

type Whose = { work: WorkOf | null; userId: string }

/** The pieces of work that used a Computer of this project, by the name each has there; the latest first. */
async function usersOf(projectId: string): Promise<{ named: Map<string, Whose>; last: string | null }> {
  const uses = await prisma.computerUse.findMany({
    where: { computer: { projectId } }, orderBy: { lastUsedAt: 'desc' },
    select: { forUserId: true, sessionId: true, session: { select: { taskId: true, conversationId: true, task: { select: { number: true, project: { select: { key: true } } } } } } },
  })
  const named = new Map<string, Whose>()
  for (const { forUserId, sessionId, session } of uses) {
    const name = workName(sessionId, session)
    if (!named.has(name)) named.set(name, { work: workOfBranch(session), userId: forUserId })
  }
  return { named, last: uses[0]?.forUserId ?? null }
}

/** Gives a row to each branch in the list that a Computer pushed and that has none. True when any was added. */
export async function recordComputerBranches(ref: WorkspaceRepoRef, list: Pick<BranchListResult, 'branches'>): Promise<boolean> {
  const pushed = ref.ownerType === 'project' ? list.branches.filter(b => b.pushed) : []
  if (pushed.length === 0) return false
  const { workspaceId, ownerType, ownerId } = ref
  const known = await prisma.workspaceBranch.findMany({ where: { workspaceId, state: 'OPEN', name: { in: pushed.map(b => b.name) } }, select: { name: true } })
  const missing = pushed.filter(b => !known.some(k => k.name === b.name))
  if (missing.length === 0) return false
  const { named, last } = await usersOf(ownerId)
  if (last === null) return false
  const made = await prisma.$transaction(async (tx) => {
    await lockWorkspaceNames(tx, workspaceId)
    const rows: WorkspaceBranch[] = []
    for (const b of missing) {
      const before = await tx.workspaceBranch.findFirst({ where: { workspaceId, name: b.name }, orderBy: { createdAt: 'desc' } })
      if (before?.state === 'OPEN') continue
      // Merged or deleted, and still in the repository for a moment, or in a list that was read before it went.
      if (before?.state === 'MERGED' && before.lastMergedCommit === b.head) continue
      if (before?.state === 'DELETED' && before.deletedAt && Date.now() - before.deletedAt.getTime() < BRANCH_WORK_TIMEOUT_MS) continue
      const whose = (b.name.startsWith(PREFIX) ? named.get(b.name.slice(PREFIX.length)) : undefined) ?? { work: null, userId: last }
      rows.push(await tx.workspaceBranch.create({ data: { workspaceId, ownerType, ownerId, name: b.name, fromComputer: true, userId: whose.userId, ...whose.work } }))
    }
    return rows
  })
  for (const row of made) emitBranchChange(row, 'created')
  return made.length > 0
}

/** Whether a Computer that may push to this branch again is still there. */
export async function computerHas(b: Pick<WorkspaceBranch, 'fromComputer' | 'ownerId' | 'taskId' | 'conversationId'>): Promise<boolean> {
  if (!b.fromComputer) return false
  const work = workOfBranch(b)
  return (await prisma.computer.count({
    where: { projectId: b.ownerId, state: { in: ON_SITE }, ...(work ? { uses: { some: { session: work } } } : {}) },
  })) > 0
}
