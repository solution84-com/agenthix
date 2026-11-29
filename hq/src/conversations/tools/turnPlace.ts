/**
 * The place a turn acts in (adr-0082, adr-0208; the unit's collaboration spec, section 3): the conversation's home,
 * for an asker who can act there; otherwise the asker's own space, where whatever the turn does is theirs alone. The
 * one answer is `members/home.ts` `workPlaceFor`, asked once when the turn's authority is minted, so the authority
 * its tools run with, the boundary its operations are written with (operationRows.ts) and the place those records
 * carry are the same one. A task's conversation is its task's place, read as the task is now.
 *
 * A turn in the asker's own space reads as a turn of a conversation in that space (`home: 'PERSON'`, no project):
 * that is what every check of a turn's place reads (the control plane's scope, knowledge, memory, the work moved to
 * the background), so none of them has to know why.
 */
import type { OverrideBoundary } from '../../agents/overrides/agentOverrideService'
import { taskRunOwner } from '../../projects/personalProject'
import { ControlPlaneError } from '../../server/controlplane/types'
import type { ConversationHomeRef } from '../contract'
import type { ConversationHomeValue } from '../../shared/conversations/protocol'
import { workPlaceFor } from '../members/home'
import { actsInHome } from '../members/reading'
import { homePlace, parsePlace } from '../sourcePlaces'

export interface TurnPlace { home: ConversationHomeValue; boundary: OverrideBoundary; projectId: string | null; taskId: string | null }

export interface TurnPlaceDeps {
  actsIn(home: { home: string; projectId: string | null; openedById: string }, askerId: string): Promise<boolean>
  taskOwner: typeof taskRunOwner
}

const liveDeps: TurnPlaceDeps = { actsIn: actsInHome, taskOwner: taskRunOwner }

export async function turnPlaceFor(conversation: ConversationHomeRef, askerId: string | null, deps: TurnPlaceDeps = liveDeps): Promise<TurnPlace> {
  if (conversation.home === 'TASK') {
    if (!conversation.taskId) throw new ControlPlaneError('invalid', "A task's conversation names no task")
    // Read from the task as it is now: a task in a personal project is its person's, any other its project's.
    const owner = await deps.taskOwner(conversation.taskId)
    if (!owner) throw new ControlPlaneError('not_found', "This conversation's task no longer exists")
    return { home: 'TASK', boundary: { type: owner.ownerType, id: owner.ownerId }, projectId: owner.projectId, taskId: conversation.taskId }
  }
  if (conversation.home === 'PROJECT' && !conversation.projectId) throw new ControlPlaneError('invalid', 'A project conversation names no project')
  const at = parsePlace(await workPlaceFor({ home: conversation.home, projectId: conversation.projectId, openedById: conversation.openedById }, askerId, deps.actsIn))
  if (at?.kind === 'person') return { home: 'PERSON', boundary: { type: 'user', id: at.id }, projectId: null, taskId: null }
  if (at?.kind === 'project') return { home: conversation.home, boundary: { type: 'project', id: at.id }, projectId: at.id, taskId: null }
  throw new ControlPlaneError('invalid', "This conversation's place cannot be read")
}

/**
 * The conversation as a turn acting for this asker reads its place: as it is, or, where the asker cannot act in the
 * home, as a conversation in the asker's own space. For what a turn is told of where its work runs (the web search
 * block: the model and the permissions a brief would get there), so it is told of the place it acts in.
 */
export async function asActedIn<T extends { home: ConversationHomeValue; projectId: string | null; openedById: string }>(
  conversation: T, askerId: string | null, actsIn: TurnPlaceDeps['actsIn'] = actsInHome,
): Promise<T> {
  if (conversation.home === 'TASK' || askerId === null) return conversation
  const at = await workPlaceFor(conversation, askerId, actsIn)
  return at === homePlace(conversation) ? conversation : { ...conversation, home: 'PERSON', projectId: null, openedById: askerId }
}
