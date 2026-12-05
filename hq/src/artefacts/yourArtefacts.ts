/**
 * Your artefacts (artefacts spec section 6, *Screens*): every artefact the person may see, across every place, each
 * naming its conversation and its place. The candidates are the conversations the person opened and the task threads
 * of the projects they are a member of; each conversation and channel is then decided by the one reading rule
 * (`seesPart`), as the conversation's own list and a project's tool are, so nothing is listed that could not be opened.
 */
import { HttpError, prisma } from 'wasp/server'
import { entitledProjectsFilter } from '../projects/membership'
import { seesPart } from './access'
import { maySeeRecord } from '../conversations/members/reading'
import { ARTEFACT_SELECT, byLastUpdated, viewOf, type ArtefactView } from './rows'

/** The place a listed artefact's conversation is homed in: a project, by its name and key, or the person's own space. */
export type ArtefactPlace = { kind: 'project'; name: string; key: string } | { kind: 'space' }

export type YourArtefact = ArtefactView & { conversationTitle: string | null; taskId: string | null; place: ArtefactPlace }

type Ctx = { user?: { id: string } | null }

export const getYourArtefacts = async (_args: unknown, context: Ctx): Promise<{ artefacts: YourArtefact[] }> => {
  if (!context.user) throw new HttpError(401, 'Not authenticated')
  return { artefacts: (await readYourArtefacts(context.user.id)).map(r => r.artefact) }
}

/**
 * Every artefact the person may see, newest first, each with the project it is listed under: its conversation's
 * project while the person is in it, else null (a chat of their own, or a project they have left). The By space
 * panel of Your artefacts groups by it (navigation, places.md §4). `onlyIds` narrows it to those artefacts, under the
 * same rule, for a list panel's Recent and a pin.
 */
export async function readYourArtefacts(userId: string, onlyIds?: string[]): Promise<Array<{ artefact: YourArtefact; projectId: string | null }>> {
  const projects = await prisma.project.findMany({ where: entitledProjectsFilter(userId), select: { id: true, name: true, key: true, personalOwnerId: true } })
  const projectIds = projects.map(p => p.id)
  // A conversation is its members'; `seesPart` then applies the reading rule to each.
  const rows = await prisma.conversationArtefact.findMany({
    where: {
      deletedAt: null, contentId: { not: null }, ...(onlyIds ? { id: { in: onlyIds } } : {}),
      conversation: { OR: [{ members: { some: { personId: userId } } }, { home: 'TASK', projectId: { in: projectIds } }] },
    },
    select: { ...ARTEFACT_SELECT, conversation: { select: { title: true, taskId: true, home: true, projectId: true } } },
  })
  const byId = new Map(projects.map(p => [p.id, p]))
  const seen = new Map<string, boolean>()
  const out: Array<{ artefact: YourArtefact; projectId: string | null }> = []
  for (const { conversation, ...row } of rows) {
    const key = `${row.conversationId}/${row.channelId ?? ''}`
    if (!seen.has(key)) seen.set(key, (await seesPart(row, userId)) !== null)
    if (!seen.get(key) || !(await maySeeRecord(row.conversationId, row, userId))) continue
    const project = conversation.projectId ? byId.get(conversation.projectId) : undefined
    // A project the person has left keeps its conversations readable to their opener, under no name of its own.
    const place: ArtefactPlace = conversation.home === 'PERSON' || project?.personalOwnerId === userId ? { kind: 'space' }
      : project ? { kind: 'project', name: project.name, key: project.key } : { kind: 'project', name: 'A project you left', key: '' }
    out.push({ artefact: { ...viewOf(row), conversationTitle: conversation.title, taskId: conversation.taskId, place }, projectId: project?.id ?? null })
  }
  return out.sort((a, b) => byLastUpdated(a.artefact, b.artefact))
}
