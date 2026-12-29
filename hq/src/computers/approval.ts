/**
 * Whether a run may use a Computer, as start_computer's setting says it: Always; or Ask, and then only by a person's
 * approval. What a person answers is kept on the session that asked, by hq's own clock, and goes to the Computer it
 * joins (uses.ts). A setting that let an agent join without asking is no approval once it is Ask.
 */
import { prisma } from 'wasp/server'
import { COMPUTER_TOOL_NAMES, type CapabilityClaims, type PendingManifest, type RunRow } from '@agenthix/core'

/** `approvedAt`: when a person approved start_computer for this very run; null when none did. */
export type MayUse = { state: 'always' | 'ask' | 'never'; approvedAt: Date | null }

const START = COMPUTER_TOOL_NAMES.start

/** The same reading of the signed permissions as the site's gate (toolPermissions.ts): a tool that is not listed asks. */
export function computerSetting({ bypassed, allowedTools, neverTools }: CapabilityClaims['permissions']): MayUse['state'] {
  if (neverTools.includes(START)) return 'never'
  return bypassed ? 'always' : allowedTools.find(t => t.name === START)?.state ?? 'ask'
}

export async function mayUseComputer(claims: Pick<CapabilityClaims, 'permissions' | 'sessionId'>, run: Pick<RunRow, 'approvedManifest'>): Promise<MayUse> {
  const state = computerSetting(claims.permissions)
  // Its site gives a run what was approved on the one before it, and nothing older.
  if (state !== 'ask' || !run.approvedManifest?.tools.includes(START)) return { state, approvedAt: null }
  const session = await prisma.agentSession.findUnique({ where: { id: claims.sessionId }, select: { computerApprovedAt: true, computerDeniedAt: true } })
  const { computerApprovedAt: approvedAt = null, computerDeniedAt: deniedAt = null } = session ?? {}
  // An older one, from before a Deny, was for another run.
  return { state, approvedAt: approvedAt && deniedAt && deniedAt >= approvedAt ? null : approvedAt }
}

/**
 * Kept before anything goes on from the answer: a Deny before the site hears it, an approval once the site has it. In a
 * conversation only the person whose work it is approves; a task's request may be approved by anyone who works on it.
 */
export async function computerAnswered(sessionId: string, asked: PendingManifest | null | undefined, approved: boolean, byUserId: string | null, at = new Date()): Promise<void> {
  if (!asked?.tools?.some(t => t.name === START)) return
  if (!approved) {
    await prisma.agentSession.updateMany({ where: { id: sessionId }, data: { computerDeniedAt: at } })
    return
  }
  const session = await prisma.agentSession.findUnique({ where: { id: sessionId }, select: { taskId: true, userId: true } })
  if (!session) return
  // Someone else's word is none, and leaves no older one to stand in for it.
  const theirs = !!session.taskId || session.userId === byUserId
  await prisma.agentSession.updateMany({ where: { id: sessionId }, data: { computerApprovedAt: theirs ? at : null } })
}
