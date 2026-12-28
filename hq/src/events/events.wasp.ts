import { action, query, type Spec } from "@wasp.sh/spec";
import { addProjectEvent, getEventDeciders, getProjectEvents, removeEventText } from "./operations" with { type: "ref" };

// What happened in a project that someone would look up later: written by people and agents, and by hq itself.
export const eventsSpec: Spec = [
  query(getProjectEvents, { entities: ["ProjectEvent"] }),
  query(getEventDeciders, { entities: ["ProjectMember"] }),
  action(addProjectEvent, { entities: ["ProjectEvent"] }),
  action(removeEventText, { entities: ["ProjectEvent"] }),
];
