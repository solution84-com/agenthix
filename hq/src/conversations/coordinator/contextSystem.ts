/**
 * The first two parts of the lead's context (context.ts): the lead's base instructions, then the agent's own and the
 * organisation's, and the compaction block once the conversation has been compacted.
 */
import { prisma } from 'wasp/server'
import type { FeatureFlag, FoldedName } from '@agenthix/core'
import type { PromptPart } from '../contract'
import { readAgentContent } from '../../packages/agentPackageService'
import { readCurrentFiles } from '../../packages/packageStore'
import { ORG_FILE } from '../../packages/orgPackageService'
import { leadBaseInstructions, leadKnowledgeRules, leadLongRules } from '../lead/instructions'
import { ZOOM_RULES } from '../long/zoom/rules'
import { compactionBlock, type OpenedSegment } from '../long/block'
import type { TurnConversation } from './claim'
import { featuresOn } from '../../features/switches'

export interface Instructions {
  agentName: string
  agentRole: string | null
  placeLabel: string
  agentInstructions: string | null
  orgInstructions: string | null
  /** The flagged features on for the organisation, whose parts of the instructions are written (adr-0172). */
  featuresOn?: readonly FeatureFlag[]
  /** The turn's folded tools by name and area (tools/foldedTools.ts), for the area lines. */
  foldedTools?: readonly FoldedName[]
  /** More than one person reads the turn's part: the instructions describe no approval, memory or place tool (lead/instructions.ts). */
  othersRead?: boolean
}

export function systemParts(i: Instructions): PromptPart[] {
  const parts: PromptPart[] = [{ text: `${leadBaseInstructions(i)}\n\n${leadKnowledgeRules()}\n\n${leadLongRules()}` }]
  if (i.agentInstructions) parts.push({ text: `# Your instructions\n\n${i.agentInstructions}` })
  if (i.orgInstructions) parts.push({ text: `# Your organisation\n\n${i.orgInstructions}` })
  parts[parts.length - 1] = { ...parts[parts.length - 1]!, cacheAfter: true }
  return parts
}

/**
 * The instructions, then, once something is folded, the compaction block and how to read further into the past, as a
 * second part with its own breakpoint: a conversation not yet folded carries neither.
 */
export function systemWithBlock(i: Instructions, segments: readonly OpenedSegment[]): PromptPart[] {
  const block = compactionBlock(segments)
  return block ? [...systemParts(i), { text: `${block}\n\n${ZOOM_RULES}`, cacheAfter: true }] : systemParts(i)
}

type Place = Pick<TurnConversation, 'home' | 'projectId'> & { taskId?: string | null }

/** The place the instructions name, from what was read of it: a task, a project, or neither (the person's own space). */
export function placeLabelOf(found: {
  task?: { number: number; title: string; project: { key: string; name: string } } | null
  project?: { name: string; key: string } | null
}): string {
  const { task, project } = found
  if (task) return `the conversation on task ${task.project.key}-${task.number} "${task.title}" in the ${task.project.name} project, which the project's people share`
  if (project) return `the ${project.name} project (key ${project.key})`
  return 'their own space'
}

async function placeLabel(conversation: Place): Promise<string> {
  if (conversation.home === 'TASK' && conversation.taskId) {
    const task = await prisma.task.findUnique({
      where: { id: conversation.taskId },
      select: { number: true, title: true, project: { select: { key: true, name: true } } },
    })
    if (task) return placeLabelOf({ task })
  }
  if (conversation.home === 'PROJECT' && conversation.projectId) {
    const project = await prisma.project.findUnique({ where: { id: conversation.projectId }, select: { name: true, key: true } })
    if (project) return placeLabelOf({ project })
  }
  return placeLabelOf({})
}

async function orgInstructions(): Promise<string | null> {
  const org = await prisma.org.findFirst({ select: { id: true } })
  const files = org ? await readCurrentFiles('org', org.id) : null
  const text = files?.find(f => f.path === ORG_FILE)?.content.toString('utf-8').trim()
  return text || null
}

export async function instructionsFor(conversation: Place, agentId: string): Promise<Instructions> {
  const [agent, content, org, place, features] = await Promise.all([
    prisma.agent.findUnique({ where: { id: agentId }, select: { name: true, role: true } }),
    readAgentContent(agentId),
    orgInstructions(),
    placeLabel(conversation),
    featuresOn(),
  ])
  return {
    agentName: agent?.name ?? 'the agent',
    agentRole: agent?.role || null,
    placeLabel: place,
    agentInstructions: content?.instructions.trim() || null,
    orgInstructions: org,
    featuresOn: features.on,
  }
}

/** The first two parts, as a turn sends them: what the summariser sends too, so it reads from the same cache. */
export async function leadSystem(
  conversation: Place,
  agentId: string,
  segments: readonly OpenedSegment[],
): Promise<PromptPart[]> {
  return systemWithBlock(await instructionsFor(conversation, agentId), segments)
}
