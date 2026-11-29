import { action, page, query, route, type Spec } from "@wasp.sh/spec";
import {
  getConversationArtefacts, getArtefact, getProjectArtefacts, openArtefact, deleteArtefact, restoreArtefact, copyArtefactTo,
} from "./operations" with { type: "ref" };
import { getYourArtefacts } from "./yourArtefacts" with { type: "ref" };
import { YourArtefactsPage } from "./pages/YourArtefactsPage" with { type: "ref" };

// Artefacts (adr-0201): what an agent made to show a conversation's people.
export const artefactsSpec: Spec = [
  query(getConversationArtefacts, { entities: ["Conversation", "ConversationArtefact", "ConversationChannel"] }),
  query(getArtefact, { entities: ["ConversationArtefact", "ConversationChannel"] }),
  query(getYourArtefacts, { entities: ["Conversation", "ConversationArtefact", "ConversationChannel", "Project"] }),
  route("YourArtefactsRoute", "/artefacts", page(YourArtefactsPage, { authRequired: true })),
  query(getProjectArtefacts, { entities: ["Conversation", "ConversationArtefact", "ConversationChannel", "Project"] }),
  action(openArtefact, { entities: ["ConversationArtefact", "Relay", "FileOpened"] }),
  action(deleteArtefact, { entities: ["ConversationArtefact"] }),
  action(restoreArtefact, { entities: ["ConversationArtefact"] }),
  action(copyArtefactTo, { entities: ["ConversationArtefact", "Project"] }),
];
