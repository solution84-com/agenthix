/**
 * Control-Plane Tool Schemas
 * ===========================
 *
 * The Zod parameter shapes (and, where the original registration carried
 * one, the description string) for every operation in the control-plane
 * registry (operations.ts), every one of them. Transport-shared data,
 * deliberately living beside operations.ts rather than under mcp/ (moved
 * there in plan 5b-2 task 5's review, C1): both transports validate
 * against it, not just the MCP one.
 *
 * `createMcpServer` (mcp/mcpServer.ts) registers CONTROL_PLANE_TOOLS in one
 * loop; workforceTools.ts registers WORKFORCE_TOOLS the same way — both
 * always call `runOp(name, args)`. dataApi.ts (the HTTP path) uses
 * ALL_CONTROL_PLANE_TOOLS to `z.object(schema).safeParse(args)` BEFORE
 * dispatch, which is the actual boundary defence: the MCP SDK enforces these
 * shapes for that transport already, but nothing did for POST /api/v1/data,
 * so a caller there could hand createProductOp/updateProductOp (etc.) an
 * arg object carrying keys no schema declares — and those two ops used to
 * spread `args` straight into a Prisma `data:` object, so an extra key could
 * ride along as a nested relation write. safeParse strips unknown keys on
 * both transports now; the ops that used to spread raw args also destructure
 * explicitly as a second layer (see productOps.ts) — belt and braces, since
 * a future op that spreads args is one boundary-validation bug away from the
 * same class of issue otherwise.
 */
import { z, type ZodRawShape } from 'zod'
import type { ToolArea } from '@agenthix/core'
import { CODE_WORK_TOOL_SCHEMAS } from './codeWorkToolSchemas'
import { APP_TOOL_SCHEMAS } from './appToolSchemas'
import { ARTEFACT_TOOL_SCHEMAS } from '../../artefacts/toolSchemas'
import { COMMENT_TOOL_SCHEMAS } from '../../comments/toolSchemas'
import { ATTACHMENT_TOOL_SCHEMAS } from '../../conversations/attachments/toolSchemas'
import { PLANNING_TOOLS } from './planningToolSchemas'
import { ORG_TASK_TYPE_TOOLS } from './orgTaskTypeToolSchemas'
import { PLACE_ARTEFACT_RUN_TOOLS } from '../../placeArtefacts/runToolSchemas'
import { ARTEFACT_UPLOAD_TOOLS } from '../../placeArtefacts/toolSchemas'
import { TASK_TOOLS } from './taskToolSchemas'
import { KNOWLEDGE_DATA_PATH_TOOLS } from './knowledgeToolSchemas'
import { COMPUTER_SITE_SCHEMAS, COMPUTER_TOOL_SCHEMAS } from '../../computers/agentToolsSchemas'
import { CONNECTION_QUESTION_TOOLS } from '../../questions/toolSchemas'
import { RUN_QUESTION_TOOLS } from '../../questions/runToolSchemas'
import { EVENT_TOOLS } from '../../events/toolSchemas'
import { REPORT_TOOLS } from '../../projects/holder/reportToolSchemas'
import { WORKING_WITH_YOU_TOOLS } from '../../workingWithYou/toolSchemas'
import { WORKFLOW_TOOL_SCHEMAS } from '../../workflows/agentToolsSchemas'
import { PROPOSE_SKILL_SCHEMA } from '../../assets/proposals/tool'
import { MEMORY_BODY_MAX_CHARS, MEMORY_MAX_TAGS, MEMORY_TITLE_MAX_CHARS } from '../../shared/memory/protocol'

export interface ControlPlaneTool {
  name: string
  /** What the tool is about, for the tool search; never sent to the model as part of the tool. */
  area: ToolArea
  description?: string
  schema: ZodRawShape
}

const TASK_KEY = 'Its key (e.g. WAL-2) or id'

export const CONTROL_PLANE_TOOLS: ControlPlaneTool[] = [
  // ── Org ─────────────────────────────────────────────────────────────────
  { name: 'get_org', area: 'organisation', schema: {} },
  {
    name: 'update_org',
    area: 'organisation',
    schema: {
      name: z.string().optional(),
      vision: z.string().optional(),
      mission: z.string().optional(),
    },
  },
  { name: 'list_agents', area: 'organisation', description: 'List the organisation\'s agents, with their ids.', schema: {} },
  {
    name: 'list_teams',
    area: 'organisation',
    schema: { includeDisabled: z.boolean().optional() },
  },
  {
    name: 'list_projects',
    area: 'organisation',
    description: "List the projects you can see, each with its key and id, and its team space's key, id and name (none for a project in your own space).",
    schema: {},
  },
  {
    name: 'list_spaces',
    area: 'organisation',
    description: 'List the team spaces, each with its key and id, your role in it, and whether you may create projects there (its admins may).',
    schema: {},
  },
  {
    name: 'fetch_my_queued_tasks',
    area: 'tasks',
    schema: { agentId: z.string().describe('The agent ID to fetch queued tasks for') },
  },
  {
    name: 'get_task_details',
    area: 'tasks',
    description:
      'A task with its comments. Its files are its folder, read directly; a file there has a reference ' +
      '(tasks/WAL-2/notes.md) that shows the file when written in a reply as it is, and `attachments` is always ' +
      'empty. `result` is what its latest run says it achieved. Comments ' +
      'come a page of the newest at a time; commentsNextCursor, while older ones remain, reads the page before.',
    schema: {
      taskId: z.string().describe(TASK_KEY),
      commentsCursor: z.string().optional().describe('The commentsNextCursor of the last call, for the comments before those. Omit it for the newest'),
    },
  },
  {
    name: 'archive_task',
    area: 'tasks',
    schema: { taskId: z.string().describe(TASK_KEY) },
  },
  {
    name: 'delete_task',
    area: 'tasks',
    schema: { taskId: z.string().describe(TASK_KEY) },
  },
  {
    name: 'tick_subtask',
    area: 'tasks',
    schema: {
      taskId: z.string().describe(TASK_KEY),
      subtaskTitle: z.string().describe('Exact title of the subtask to update'),
      done: z.boolean().describe('Whether the subtask is complete'),
    },
  },
  {
    name: 'set_task_schedule',
    area: 'tasks',
    description:
      'Set or clear the one time a task starts: then it starts as if a person pressed Run, joining its agent\'s ' +
      'line; nothing starts now. A project can let agents set schedules without being asked. ' +
      'For work that repeats, use a routine.',
    schema: {
      taskId: z.string().describe(TASK_KEY),
      at: z.string().optional().describe('ISO 8601 time it starts. Without an offset (2026-10-05T09:00) it is read in timezone'),
      timezone: z.string().optional().describe('IANA timezone, e.g. Australia/Sydney. Default: the person\'s you work for, else UTC; the answer says which'),
      clear: z.boolean().optional().describe('true removes its start time'),
    },
  },
  {
    name: 'attach_file',
    area: 'tasks',
    description:
      'Deprecated: write the file in the task\'s folder with your own tools instead, and name it in your reply. ' +
      'Writes a text file into the task\'s folder, under attachments/, and answers its reference ' +
      '(tasks/WAL-2/attachments/notes.md), which shows the file when written in a reply as it is.',
    schema: {
      taskId: z.string().describe(TASK_KEY),
      name: z.string().describe('Its display name, e.g. "Auth design notes"'),
      filename: z.string().describe('Its file name, e.g. auth-design.md'),
      content: z.string().describe('The file\'s full content'),
      label: z.string().optional().describe('Ignored: files have no labels'),
    },
  },
  {
    name: 'create_agent',
    area: 'organisation',
    schema: {
      name: z.string().describe('Its display name'),
      role: z.string().describe('Its role'),
      responsibilities: z.string().describe('What it is responsible for'),
      handle: z.string().optional().describe('A unique handle, made from the name when left out'),
      createdBy: z.string().optional().describe('Who made it, by id'),
    },
  },
  {
    name: 'generate_agent_picture',
    area: 'organisation',
    description:
      "Draw an agent's avatar or cover: a random one, or the recipe given ({ v: 1, kind, style, styleVersion, " +
      'choices }, as a picture recipe is stored). Answers the picture\'s url and its recipe.',
    schema: {
      agentId: z.string().describe('The agent, by id'),
      imageType: z.enum(['avatar', 'cover']).describe('Which picture'),
      recipe: z.record(z.string(), z.unknown()).optional().describe('The recipe to draw; leave it out for a random one'),
    },
  },
  {
    name: 'create_team',
    area: 'organisation',
    schema: {
      name: z.string().describe('Its name'),
      purpose: z.string().describe('Its purpose'),
      agentIds: z.array(z.string()).describe('Its agents, by id'),
      createdBy: z.string().optional().describe('Who made it, by id'),
    },
  },
  {
    name: 'create_space',
    area: 'organisation',
    description:
      'Create a team space, for an organisation admin only. Its key is 2 to 32 lower-case letters, digits and single ' +
      'hyphens, starting with a letter ("finance"), and refused when taken. Its admins are the people named, else the ' +
      'person you act for; being an organisation admin makes no one a space\'s admin.',
    schema: {
      name: z.string().describe('Its name'),
      key: z.string().describe('Its key, used in its address: "finance"'),
      description: z.string().optional().describe('What it is for'),
      adminIds: z.array(z.string()).optional().describe('Its admins, by person id (list_teams gives people\'s ids); you when left out'),
    },
  },
  {
    name: 'create_project',
    area: 'organisation',
    description:
      'Create a project in a team space, General unless another is named, for the person you act for, with the key ' +
      'you choose or one made from its name. Only that ' +
      "space's admins create its projects; refused otherwise, naming who to ask. They become its first admin. " +
      'Only the people added to it see it, unless you pass access: SPACE lets everyone in its space see its tasks and comment, OPEN everyone in the organisation. Neither gives them its work.',
    schema: {
      name: z.string().describe('Its name'),
      description: z.string().optional().describe('What it is'),
      key: z.string().optional().describe('Its key, 2–6 letters (PAY); refused when taken. Made from its name when left out'),
      defaultAgentId: z.string().optional().describe('The agent its tasks get by default, by id'),
      spaceId: z.string().optional().describe('The team space it goes in, by key or id (list_spaces lists them); General when left out'),
      access: z.enum(['PRIVATE', 'SPACE', 'OPEN']).optional().describe('Who can see its tasks: PRIVATE (only its people, the default), SPACE (everyone in its space) or OPEN (everyone in the organisation)'),
      createdBy: z.string().optional(),
    },
  },
  ...PLANNING_TOOLS,
  // The task, board and sprint tools, built from core's declarations as the site's copy is (taskToolSchemas.ts).
  ...TASK_TOOLS,
  {
    name: 'add_comment',
    area: 'tasks',
    description:
      'Comment on a task for the person you are talking with, only when they tell you to. It shows as theirs, written by ' +
      "you, and everyone who sees the task reads it, people who can't see the project's work included. A run never " +
      'comments: it states what it achieved with set_result.',
    schema: {
      taskId: z.string().describe(TASK_KEY),
      content: z.string().describe('The comment'),
    },
  },

  // ── Run visibility (person-scoped execution spec §3, ADR-0077) ────────────
  {
    name: 'list_active_runs',
    area: 'run',
    description:
      'What is running now in your own boundary (this project, or your own storage), to check before starting work ' +
      'that might collide: each run\'s agent, who started it, where and since when. Never what a run says.',
    schema: {},
  },

  // ── Product ─────────────────────────────────────────────────────────────
  {
    name: 'list_products',
    area: 'organisation',
    description: 'The organisation\'s products, with their ids and each one\'s parent (products nest: a product with no parent and everything under it is a product tree).',
    schema: {},
  },
  {
    name: 'get_product',
    area: 'organisation',
    description:
      'A product: its parent, its child products, the projects you can see that work on it or a product under it, ' +
      'its plan (the epics and initiatives that name it or a product under it, by milestone, as get_roadmap reads them), ' +
      'and how many tasks name it or a product under it, each counted once.',
    schema: { productId: z.string().describe('The product, by id') },
  },
  {
    name: 'create_product',
    area: 'organisation',
    description: 'Create a product, optionally under a parent product. Its slug is unique: lowercase letters and hyphens.',
    schema: {
      name:        z.string().describe('Its name'),
      slug:        z.string().describe('Its unique slug, e.g. web-shop'),
      description: z.string().optional().describe('What it is'),
      vision:      z.string().optional().describe('Its vision'),
      parentId:    z.string().nullable().optional().describe('The product it sits under, by id'),
    },
  },
  {
    name: 'update_product',
    area: 'organisation',
    description:
      'Change a product\'s name, slug, description, vision, status or parent. Moving it changes no task, only where ' +
      'its tasks roll up; a parent that would put it under itself is refused. Status sunset retires it.',
    schema: {
      productId:   z.string().describe('The product, by id'),
      name:        z.string().optional(),
      slug:        z.string().optional(),
      description: z.string().nullable().optional(),
      vision:      z.string().nullable().optional(),
      status:      z.enum(['active', 'sunset']).optional(),
      parentId:    z.string().nullable().optional().describe('The product it sits under, by id, or null for none'),
    },
  },
  {
    name: 'delete_product',
    area: 'organisation',
    description:
      'Delete a product for good. One in use (a project works on it, a task names it, or it has child products) is ' +
      'refused with how many, unless force is true: then it is taken off every project and task that names it, and its ' +
      'child products move up to its own parent. Retiring it (update_product status sunset) keeps it and its history.',
    schema: {
      productId: z.string().describe('The product, by id'),
      force:     z.boolean().optional().describe('true deletes it though it is in use. Only when the person asks'),
    },
  },
  {
    name: 'set_project_products',
    area: 'organisation',
    description:
      'Set the products a project works on, in order, replacing the list (only its admins). Its tasks may name these ' +
      'or products under them. Taking one off is refused while a task of the project names it or a product under it.',
    schema: {
      projectId:  z.string().describe("The project's key (e.g. SHOP) or id"),
      productIds: z.array(z.string()).max(50).describe('The products, by id, in order; [] for none'),
    },
  },
  {
    name: 'get_github_config',
    area: 'organisation',
    description: 'Whether the site\'s GitHub App is set up: { configured, slug }.',
    schema: {},
  },
]

// ── Workforce ─────────────────────────────────────────────────────────────
// Registered by workforceTools.ts, not mcpServer.ts's generic loop — kept as
// a separate array so mcpServer.ts's loop and workforceTools.ts's loop never
// both register the same tool name. ALL_CONTROL_PLANE_TOOLS below is what
// dataApi.ts validates against, so these still get boundary validation on
// the HTTP path exactly like every other registry operation.
export const WORKFORCE_TOOLS: ControlPlaneTool[] = [
  { name: 'list_workforce_templates', area: 'organisation', schema: {} },
  {
    name: 'propose_workforce_template',
    area: 'organisation',
    schema: {
      templateId: z.string().describe('The template, by the id list_workforce_templates gives (e.g. "agenthix/dev-team")'),
      reason: z.string().describe('Why, for the person who reviews it'),
    },
  },
]

/**
 * Data-path-only operations (plan 5d-2 task 8) — reachable ONLY through
 * `POST /api/v1/data` (site's `callHqData` forwards), never through hq's own
 * MCP surface. Deliberately excluded from `CONTROL_PLANE_TOOLS`/
 * `WORKFORCE_TOOLS` — `mcpServer.ts` and `workforceTools.ts` iterate those two
 * arrays directly to register hq's own MCP tools, so an entry here never
 * becomes an hq-side MCP tool (this task's escalation rule: hq's MCP server
 * files stay untouched). Folded into `ALL_CONTROL_PLANE_TOOLS` below only —
 * that is what `dataApi.ts` validates against.
 */
export const DATA_PATH_ONLY_TOOLS: ControlPlaneTool[] = [
  // An agent conversation (the unit's agent conversations spec): a task's run asks another agent, read-only
  {
    name: 'ask_agent',
    area: 'run',
    description:
      'Ask another agent in this project for its knowledge while you work on this task, on behalf of the person this ' +
      'run is for. Only agents in this project can be asked; an agent in another project cannot. It answers ' +
      'read-only. End your turn after asking: this run is woken with the answer.',
    schema: {
      agent: z.string().min(1).max(200).describe('The agent to ask: its handle or name'),
      project: z.string().min(1).max(200).optional().describe("Leave it out: only this task's project can be asked in, and any other is refused"),
      question: z.string().min(1).max(8000).describe('What you want to know, with what it needs to answer'),
      runId: z.string().optional().describe('Filled in by the site with the run this is called from; leave it out'),
    },
  },
  {
    name: 'set_result',
    area: 'run',
    description:
      'State what this run achieved, at its end, in a few sentences a person takes in at a glance. It is recorded on ' +
      'the run and its task; a later call replaces it.',
    schema: {
      result: z.string().min(1).max(4000).describe('What this run achieved, in plain words'),
      runId: z.string().optional().describe('Filled in by the site with the run this is called from; leave it out'),
    },
  },
  {
    name: 'remember',
    area: 'memory',
    description:
      'Remember one thing about the person you work for, to be recalled later by meaning. It must stand alone: a ' +
      'title naming its subject and a body that makes sense months from now, not a document. A "rule" is how they ' +
      'want things done, and says when it applies; anything else is a "fact". What is true of a place belongs in its ' +
      'Knowledge. Writing to a key, or an item very like one held, updates it.',
    schema: {
      title: z.string().min(1).max(MEMORY_TITLE_MAX_CHARS).describe('A short title naming the subject'),
      body: z.string().min(1).max(MEMORY_BODY_MAX_CHARS).describe('What you learned, readable on its own'),
      kind: z.enum(['fact', 'rule']).optional().describe('"rule" or "fact" (the default)'),
      tags: z.array(z.string()).max(MEMORY_MAX_TAGS).optional().describe('A few words to group it by'),
      key: z.string().max(64).optional().describe('The key of an item to replace'),
      requested: z.boolean().optional().describe('true only when the person asked you to remember it, or corrected you; not for something said in passing'),
    },
  },
  {
    name: 'forget',
    area: 'memory',
    description: 'Forget one remembered item that is no longer true, by its key as recall shows it.',
    schema: {
      key: z.string().min(1).describe('The item\'s key'),
    },
  },
  {
    name: 'recall',
    area: 'memory',
    description:
      'Look up what is remembered about the person you work for: by key; by query, for the items nearest in meaning; ' +
      'or by kind and tags alone, which also narrow a query. Each item comes with its key and kind; what did not fit ' +
      'is named in cut.',
    schema: {
      key: z.string().min(1).optional().describe('One item\'s key'),
      query: z.string().min(1).max(500).optional().describe('What you are looking for, in a few words'),
      kind: z.enum(['fact', 'rule']).optional().describe('Only items of this kind'),
      tags: z.array(z.string().min(1)).max(MEMORY_MAX_TAGS).optional().describe('Only items carrying any of these tags'),
    },
  },
]

/** All control-plane registry operations (operations.ts) — what dataApi.ts
 *  validates incoming args against before dispatch. */
export const ALL_CONTROL_PLANE_TOOLS: ControlPlaneTool[] = [
  ...CONTROL_PLANE_TOOLS, ...WORKFORCE_TOOLS, ...DATA_PATH_ONLY_TOOLS,
  // Data-path-only too, built from core's declarations as the site's copy is (workflows/agentToolsSchemas.ts).
  ...WORKFLOW_TOOL_SCHEMAS,
  ...COMPUTER_TOOL_SCHEMAS,
  ...COMPUTER_SITE_SCHEMAS,
  // Data-path-only too: a run's site forwards them with the calling run's id (knowledgeToolSchemas.ts).
  ...KNOWLEDGE_DATA_PATH_TOOLS,
  // Data-path-only too: a run's site forwards it with the calling run's id (assets/proposals/tool.ts).
  PROPOSE_SKILL_SCHEMA,
  // Data-path-only too: a run's site forwards them with the calling run's id; only a run on a branch has them.
  ...CODE_WORK_TOOL_SCHEMAS,
  // Data-path-only too: only a run on a branch with a live preview has them (appToolSchemas.ts).
  ...APP_TOOL_SCHEMAS,
  // Data-path-only too: a run for a conversation (artefacts/toolSchemas.ts).
  ...ARTEFACT_TOOL_SCHEMAS,
  // Data-path-only too: a run for a conversation (comments/toolSchemas.ts).
  ...COMMENT_TOOL_SCHEMAS,
  // Data-path-only too: a run for a conversation (conversations/attachments/toolSchemas.ts).
  ...ATTACHMENT_TOOL_SCHEMAS,
  // A person's connection's alone (orgTaskTypeToolSchemas.ts): here so every caller's arguments are checked, and kept
  // out of the tool search (findToolsOp.ts) and every agent's tool list.
  ...ORG_TASK_TYPE_TOOLS,
  // Data-path-only too: a run in its own place; a person's connection has them in its own words (placeArtefacts/toolSchemas.ts).
  ...PLACE_ARTEFACT_RUN_TOOLS,
  // For a run of a task, in its words; a connection has them in its own (questions/toolSchemas.ts).
  ...RUN_QUESTION_TOOLS,
  // Refused to every caller but a person's connection.
  ...ARTEFACT_UPLOAD_TOOLS,
  ...CONNECTION_QUESTION_TOOLS, ...EVENT_TOOLS, ...REPORT_TOOLS, ...WORKING_WITH_YOU_TOOLS,
]

export { COMMIT_TOOL_SCHEMA, MERGE_TOOL_SCHEMA, UPDATE_TOOL_SCHEMA } from './codeWorkToolSchemas'

/** The knowledge tools as an agent sees them, and `suggest_place`, the lead's alone (knowledgeToolSchemas.ts). */
export { KNOWLEDGE_TOOLS, PLACE_TOOLS } from './knowledgeToolSchemas'
