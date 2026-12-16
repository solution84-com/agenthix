/**
 * The organisation's task types' tools (orgTaskTypeOps.ts): a person's connection's alone. They are registered at hq's
 * /mcp beside CONTROL_PLANE_TOOLS, and are in no list an agent's run or a conversation's turn is offered.
 */
import { z } from 'zod'
import { TASK_STATES, TASK_TYPE_NAME_MAX_LENGTH } from '@agenthix/core'
import type { ControlPlaneTool } from './toolSchemas'

const TYPE_ID = "The organisation type's id (list_org_task_types lists them)"

/** Their names: no agent's tool list or tool search has them, and no turn may call them (turnCaller.ts). */
export const ORG_TASK_TYPE_TOOL_NAMES: readonly string[] = ['list_org_task_types', 'create_org_task_type', 'update_org_task_type', 'archive_org_task_type']

export const ORG_TASK_TYPE_TOOLS: ControlPlaneTool[] = [
  {
    name: 'list_org_task_types',
    area: 'organisation',
    description:
      "List the organisation's task types: each defined once, with its statuses, and offered in every project beside the " +
      "project's own. A task names one by its typeId, as it names a project's type.",
    schema: { includeArchived: z.boolean().optional().describe('true includes archived ones') },
  },
  {
    name: 'create_org_task_type',
    area: 'organisation',
    description:
      'Make a task type for the whole organisation, offered in every project, with its statuses in order; without ' +
      "statuses it has one per task state. Its name can't be one any project's type or the organisation's has. Needs an " +
      'organisation admin.',
    schema: {
      name: z.string().min(1).max(TASK_TYPE_NAME_MAX_LENGTH).describe('Its name'),
      icon: z.string().optional().describe('An icon, by name: lowercase letters, digits and hyphens. task when left out'),
      statuses: z.array(z.object({
        name: z.string().describe('The status\'s name'),
        state: z.enum(TASK_STATES).describe('The task state it is in'),
        default: z.boolean().optional().describe('true: where a task set to that state lands. The state\'s first status when none is'),
      })).optional().describe('Its statuses in order, at least one in every task state. One per state when left out'),
    },
  },
  {
    name: 'update_org_task_type',
    area: 'organisation',
    description: "Rename one of the organisation's task types, or change its icon: every project sees the change. Needs an organisation admin.",
    schema: {
      typeId: z.string().describe(TYPE_ID),
      name: z.string().min(1).max(TASK_TYPE_NAME_MAX_LENGTH).optional().describe('Its new name'),
      icon: z.string().optional().describe('Its new icon'),
    },
  },
  {
    name: 'archive_org_task_type',
    area: 'organisation',
    description:
      "Archive one of the organisation's task types, so no new task is made of it; refused while a task of it is open in " +
      'any project. archived: false brings it back. It is never deleted. Needs an organisation admin.',
    schema: {
      typeId: z.string().describe(TYPE_ID),
      archived: z.boolean().optional().describe('false brings it back; true when left out'),
    },
  },
]
