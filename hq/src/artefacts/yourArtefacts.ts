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
  const userId = context.user.id
  const projects = await prisma.project.findMany({ where: entitledProjectsFilter(userId), select: { id: true, name: true, key: true, personalOwnerId: true } })
  const projectIds = projects.map(p => p.id)
  // A conversation is its members'; `seesPart` then applies the reading rule to each.
  const rows = await prisma.conversationArtefact.findMany({
    where: {
      deletedAt: null, contentId: { not: null },
      conversation: { OR: [{ members: { some: { personId: userId } } }, { home: 'TASK', projectId: { in: projectIds } }] },
    },
    select: { ...ARTEFACT_SELECT, conversation: { select: { title: true, taskId: true, home: true, projectId: true } } },
  })
  const byId = new Map(projects.map(p => [p.id, p]))
  const seen = new Map<string, boolean>()
  const out: YourArtefact[] = []
  for (const { conversation, ...row } of rows) {
    const key = `${row.conversationId}/${row.channelId ?? ''}`
    if (!seen.has(key)) seen.set(key, (await seesPart(row, userId)) !== null)
    if (!seen.get(key) || !(await maySeeRecord(row.conversationId, row, userId))) continue
    const project = conversation.projectId ? byId.get(conversation.projectId) : undefined
    // A project the person has left keeps its conversations readable to their opener, under no name of its own.
    const place: ArtefactPlace = conversation.home === 'PERSON' || project?.personalOwnerId === userId ? { kind: 'space' }
      : project ? { kind: 'project', name: project.name, key: project.key } : { kind: 'project', name: 'A project you left', key: '' }
    out.push({ ...viewOf(row), conversationTitle: conversation.title, taskId: conversation.taskId, place })
  }
  return { artefacts: out.sort(byLastUpdated) }
}
