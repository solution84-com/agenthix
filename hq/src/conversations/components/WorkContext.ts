import type { ConversationAgentView, ConversationPersonView } from '../../shared/conversations/protocol'
import type { SaveToTask } from './SaveToTask'

/** What the thread's cards need from the conversation: who reads it, the work it knows, where things open. */
export type WorkContext = {
  conversationId: string
  myId: string | null
  /** Where a new conversation with this agent starts, for the lead's offer of one. */
  newConversationHref?: string
  /** The place's address, where an action line's *Show in …* opens a tool. */
  placePath?: string
  /** Everyone who has spoken here, by whose names another person's messages are named. */
  people?: ConversationPersonView[]
  /** In a task's thread, every agent that may have answered in it, so a reply keeps the name of the agent that wrote it after the task changed hands. */
  agentsById?: Record<string, ConversationAgentView>
  /** In a task's conversation, for someone who may comment: saves a message's words to the task as a comment. */
  saveToTask?: SaveToTask
}

/**
 * The agents a thread names replies by: a task's thread passes its own; an agent conversation's view says which
 * agents wrote in it, so each answer is named by the agent that gave it rather than the conversation's agent.
 */
export function writersById(given: Record<string, ConversationAgentView> | undefined, view: { agents?: ConversationAgentView[] }): Record<string, ConversationAgentView> | undefined {
  return given ?? (view.agents ? Object.fromEntries(view.agents.map(a => [a.id, a])) : undefined)
}
