import { query, type Spec } from "@wasp.sh/spec";
import { getAgentAskCards } from "./askCards" with { type: "ref" };
import { getMyAgentConversations } from "./listing" with { type: "ref" };

export const agentConversationsSpec: Spec = [
    // The asks of a task's runs, as cards on the task: no content, and the asked agent's project only for a viewer who can access it.
    query(getAgentAskCards, { entities: ["AgentAsk", "Task", "Agent", "User", "Project", "ConversationMember"] }),
    // My agent conversations, in a project's Conversations tab.
    query(getMyAgentConversations, { entities: ["AgentConversation", "Conversation", "Task", "Project", "AgentAsk", "Agent", "ConversationMessage", "User"] }),
];
