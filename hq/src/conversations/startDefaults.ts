/**
 * The new-conversation box's defaults (collaboration, section 3, *Starting a conversation*): ＋ opens the message box
 * at once with *With* filled in. From inside a project, that project's agent, "From Storefront", and *Where* the
 * project; otherwise the agent the person talked to last, and *Where* their own space. *Where* shows only once an
 * agent is in *With* (a screen's rule); a conversation of people only has no *Where*. Only agents the person may start
 * a conversation with there are offered (`agentChoicesFor`, which also refuses a project they may not work in), and
 * `startConversation` checks the choice again.
 */
import { HttpError, prisma } from 'wasp/server'
import type { GetStartDefaultsArgs, StartDefaults } from '@agenthix/core'
import { agentChoicesFor } from './primaryAgent'

type Ctx = { user?: { id: string } | null }

/** The pick from what is known: the first of `preferred` that is a choice, else the first choice. */
export function pickAgent(choices: readonly string[], preferred: ReadonlyArray<string | null>): string | null {
  return preferred.find((id): id is string => id !== null && choices.includes(id)) ?? choices[0] ?? null
}

/** The agent the person talked to last: the newest conversation they are in that has one. */
async function lastTalkedTo(userId: string): Promise<string | null> {
  const row = await prisma.conversation.findFirst({
    where: { members: { some: { personId: userId } }, agentId: { not: null }, home: { in: ['PERSON', 'PROJECT'] } },
    orderBy: { lastMessageAt: 'desc' },
    select: { agentId: true },
  })
  return row?.agentId ?? null
}

export const getStartDefaults = async (args: GetStartDefaultsArgs, context: Ctx): Promise<StartDefaults> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  const userId = context.user.id
  const projectId = args?.projectId
  if (projectId !== undefined && (typeof projectId !== 'string' || projectId === '' || projectId.length > 100)) {
    throw new HttpError(400, 'Name the project, or none')
  }
  if (projectId) {
    // Refuses a project the person may not work in before anything of it is read.
    const choices = (await agentChoicesFor({ home: 'PROJECT', projectId }, userId)).map(a => a.id)
    const project = await prisma.project.findUniqueOrThrow({ where: { id: projectId }, select: { name: true, defaultAgentId: true, personalSpace: true } })
    if (!project.personalSpace) {
      const from = { projectId, name: project.name }
      return { agentId: pickAgent(choices, [project.defaultAgentId]), from, where: { kind: 'project', ...from } }
    }
  }
  const choices = (await agentChoicesFor({ home: 'PERSON' }, userId)).map(a => a.id)
  return { agentId: pickAgent(choices, [await lastTalkedTo(userId)]), from: null, where: { kind: 'space' } }
}
