import { action, query, type Spec } from "@wasp.sh/spec";
import { getPanelList, findInPlace, recordOpen } from "./lists/listOperations" with { type: "ref" };

export const navigationSpec: Spec = [
    // RecentOpen is left out of the two reads on purpose: recording an open must not refetch an open panel and move
    // the row under the pointer (places.md L13); its new order shows the next time the panel is read. A pin does.
    query(getPanelList, { entities: ["Pin", "Project", "ProjectMember", "Space", "SpaceMember", "Board", "Task", "Routine", "ProjectAgent", "Conversation", "ConversationArtefact"] }),
    query(findInPlace, { entities: ["Project", "ProjectMember", "Space", "SpaceMember", "Board", "Task", "Routine", "ProjectAgent", "Conversation", "ConversationArtefact"] }),
    action(recordOpen, { entities: ["RecentOpen"] }),
];
