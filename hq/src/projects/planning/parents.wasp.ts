import { action, query, type Spec } from "@wasp.sh/spec";
import { addTaskBlocker, getTaskBlockers, removeTaskBlocker } from "./blockerOperations" with { type: "ref" };
import { findTasks } from "./findTasks" with { type: "ref" };
import { addSubtasks, takeOffSubtask } from "./parentOperations" with { type: "ref" };

/** A task's parent, its subtasks and what it waits on, across projects (adr-0233). */
export const parentsSpec: Spec = [
    query(findTasks, { entities: ["Task", "Project"] }),
    query(getTaskBlockers, { entities: ["Task", "TaskBlock", "Project"] }),
    action(addSubtasks, { entities: ["Task", "TaskActivity"] }),
    action(takeOffSubtask, { entities: ["Task", "TaskActivity"] }),
    action(addTaskBlocker, { entities: ["Task", "TaskBlock", "TaskActivity"] }),
    action(removeTaskBlocker, { entities: ["Task", "TaskBlock", "TaskActivity"] }),
];
