import { action, query, type Spec } from "@wasp.sh/spec";
import { getPins } from "./queries" with { type: "ref" };
import { pinItem, unpinItem, reorderPins } from "./actions" with { type: "ref" };

export const pinsSpec: Spec = [
    query(getPins, { entities: ["Pin", "Project", "Board", "Agent", "Space"] }),
    action(pinItem, { entities: ["Pin", "Project", "Board", "Agent", "Space"] }),
    action(unpinItem, { entities: ["Pin"] }),
    action(reorderPins, { entities: ["Pin"] }),
];
