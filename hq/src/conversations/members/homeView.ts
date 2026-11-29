/** A conversation's home as a client is shown it (core's `ConversationHomeView`): a project by name, or a person's own space. */
import { prisma } from 'wasp/server'
import type { ConversationHomeView } from '@agenthix/core'
import { personById } from '../../server/identity/people'
import type { HomeFacts } from '../sourcePlaces'

/**
 * The home's name is shown to every member, whatever they can access (the header's second line, "Storefront ·
 * Mia, Kernel"): it names where work runs by default, never what is in it.
 */
export async function homeViewOf(home: HomeFacts, viewerId: string): Promise<ConversationHomeView> {
  if (home.home === 'PERSON') {
    const person = await personById(home.openedById)
    return { kind: 'space', personId: home.openedById, name: person.name, yours: home.openedById === viewerId }
  }
  const project = home.projectId ? await prisma.project.findUnique({ where: { id: home.projectId }, select: { name: true } }) : null
  return { kind: 'project', projectId: home.projectId ?? '', name: project?.name ?? '' }
}
