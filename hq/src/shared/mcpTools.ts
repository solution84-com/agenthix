/**
 * MCP tool registry
 * =================
 * Single source of truth for all system MCP tool identifiers, organised by
 * domain group — matching the canonical tool reference in docs/domains/tools/tools.md.
 *
 * Domain groups: PLATFORM, ORG, PRODUCT, PROJECT, BOARD, MILESTONE, RUN, TASK, AGENT, LIBRARY, GIT, MEMORY, WORKFLOW,
 * KNOWLEDGE, PLACE_ARTEFACT, SKILL, PLACE, CODE, APPS
 *
 * Access tiers (cross-cutting):
 *   ALWAYS_INJECTED  — PLATFORM tools + task execution lifecycle; never user-configurable
 *   DEFAULT_ON       — included when allowedTools is null
 *   ASK_FIRST        — a person is asked each time when allowedTools is null
 *   ADMINISTRATIVE   — off by default; must be explicitly granted
 *
 * A group in no tier is defined, not offered: PLACE, until a conversation's places are served; CODE, which only a run
 * on a code workspace is given, by its dispatch rather than by a tier; APPS, which only a run on a branch with a live
 * preview is given, the same way.
 *
 * Tool names are stored and passed around in our raw format (e.g. 'create_task').
 * Runtime adapters are responsible for translating to their own naming scheme.
 */
import {
  ATTACHMENT_COPY_TOOL, COMPUTER_TOOL_NAMES, COMMIT_TOOL_NAME, LIST_APPS_TOOL, MERGE_TOOL_NAME, PROPOSE_SKILL_TOOL, RELOAD_VIEW_TOOL, SET_AUTO_RELOAD_TOOL, START_APP_TOOL,
  STOP_APP_TOOL, UPDATE_TOOL_NAME, WORKFLOW_TOOL_NAMES,
} from '@agenthix/core'
import { ALL_RUNTIME_TOOL_NAMES } from './runtimeTools'

// ── Tool registry (by domain) ─────────────────────────────────────────────────

export const SYSTEM_MCP_TOOLS = {

  /**
   * Infrastructure — not shown in UI. Always injected and never user-configurable.
   */
  PLATFORM: {
    PING:               'ping',
    GET_SITE_INFO:      'get_site_info',
    STOP_PROCESSES:     'stop_processes',
  },

  /** Organisation and team management. */
  ORG: {
    GET_ORG:     'get_org',
    UPDATE_ORG:  'update_org',
    LIST_TEAMS:  'list_teams',
    CREATE_TEAM: 'create_team',
  },

  /** Product vision and membership. */
  PRODUCT: {
    LIST_PRODUCTS:  'list_products',
    GET_PRODUCT:    'get_product',
    CREATE_PRODUCT: 'create_product',
    UPDATE_PRODUCT: 'update_product',
    DELETE_PRODUCT: 'delete_product',
    SET_PROJECT_PRODUCTS: 'set_project_products',
  },

  /** Dev projects. */
  PROJECT: {
    LIST_PROJECTS:  'list_projects',
    LIST_SPACES:    'list_spaces',
    CREATE_SPACE:   'create_space',
    CREATE_PROJECT: 'create_project',
  },

  /** Kanban boards within projects. */
  BOARD: {
    LIST_BOARDS:  'list_boards',
    GET_BOARD:    'get_board',
    CREATE_BOARD: 'create_board',
    RENAME_SPRINT: 'rename_sprint',
    FINISH_SPRINT: 'finish_sprint',
    START_SPRINT: 'start_sprint',
  },

  /** Milestones, which tasks of any project may be due for, and the roadmap over them. */
  MILESTONE: {
    LIST_MILESTONES:  'list_milestones',
    GET_ROADMAP:      'get_roadmap',
    CREATE_MILESTONE: 'create_milestone',
    UPDATE_MILESTONE: 'update_milestone',
    DELETE_MILESTONE: 'delete_milestone',
  },

  /**
   * What is running now, in the caller's own boundary (person-scoped
   * execution spec §3, ADR-0077). Scope follows the run's own capability —
   * a project run sees the project's runs, a personal run sees only its own
   * — never an argument the caller supplies.
   */
  RUN: {
    LIST_ACTIVE_RUNS: 'list_active_runs',
    /** A run states what it achieved, at its end (workers and results spec, Results). */
    SET_RESULT:       'set_result',
    /** A task's run asks another agent, read-only, in an agent conversation (the unit's agent conversations spec). */
    ASK_AGENT:        'ask_agent',
    /** A task's run asks a person something it needs decided, and reads what came of it (Home and Questions spec, Q14). */
    ASK_QUESTION:     'ask_question',
    READ_ANSWERS:     'read_answers',
  },

  /**
   * Tasks — includes execution lifecycle tools (always injected) and
   * configurable read/write/destructive tools.
   */
  TASK: {
    // Always injected — task execution lifecycle
    FETCH_MY_QUEUED_TASKS: 'fetch_my_queued_tasks',
    GET_TASK_DETAILS:      'get_task_details',
    ADD_COMMENT:           'add_comment',
    RUN_TASK:              'run_task',
    // Default on
    LIST_TASKS:            'list_tasks',
    CREATE_TASK:           'create_task',
    UPDATE_TASK:           'update_task',
    CHANGE_TASKS:          'change_tasks',
    ATTACH_FILE:           'attach_file',
    SET_TASK_SCHEDULE:     'set_task_schedule',
    CREATE_ROUTINE:        'create_routine',
    UPDATE_ROUTINE:        'update_routine',
    // Administrative
    ARCHIVE_TASK:          'archive_task',
    DELETE_TASK:           'delete_task',
  },

  /** Agent management. */
  AGENT: {
    LIST_AGENTS:        'list_agents',
    CREATE_AGENT:       'create_agent',
    GENERATE_AGENT_PICTURE: 'generate_agent_picture',
  },

  /** Workforce templates. */
  LIBRARY: {
    LIST_WORKFORCE_TEMPLATES:   'list_workforce_templates',
    PROPOSE_WORKFORCE_TEMPLATE: 'propose_workforce_template',
  },

  /** GitHub integration configuration. */
  GIT: {
    GET_GITHUB_CONFIG: 'get_github_config',
  },

  /**
   * What an agent learned as it worked, recalled by meaning (memory and
   * knowledge spec). Always injected: every run reaches at least the memory of
   * its place, and hq's own operation decides which scopes a run may use.
   */
  MEMORY: {
    REMEMBER: 'remember',
    FORGET:   'forget',
    RECALL:   'recall',
  },

  /** A project's Computers (adr-0243), declared in core. Withheld from a run whose organisation has them off, or that is in no project. */
  COMPUTER: {
    LIST_COMPUTERS:   COMPUTER_TOOL_NAMES.list,
    START_COMPUTER:   COMPUTER_TOOL_NAMES.start,
    RELEASE_COMPUTER: COMPUTER_TOOL_NAMES.release,
    PREVIEW_COMPUTER_APP: COMPUTER_TOOL_NAMES.preview,
  },

  /** Working on the Computer a run has joined (core's workTools.ts), served by the site itself. */
  COMPUTER_WORK: {
    COMPUTER_RUN: 'computer_run',
    COMPUTER_COMMAND: 'computer_command',
    COMPUTER_READ: 'computer_read',
    COMPUTER_WRITE: 'computer_write',
    COMPUTER_EDIT: 'computer_edit',
    COMPUTER_SEARCH: 'computer_search',
    COMPUTER_FILES: 'computer_files',
  },

  /**
   * The workflow tools (workflows spec part 1, *The agent's tools*; adr-0148), declared in core. Always injected:
   * they reach only the run's own place, and run only what a person approved, so there is nothing to turn off.
   */
  WORKFLOW: {
    LIST_WORKFLOWS:   WORKFLOW_TOOL_NAMES.list,
    PROPOSE_WORKFLOW: WORKFLOW_TOOL_NAMES.propose,
    RUN_WORKFLOW:     WORKFLOW_TOOL_NAMES.run,
    WORKFLOW_RUN:     WORKFLOW_TOOL_NAMES.runState,
  },

  /**
   * Knowledge at every level, shaped like the native Grep, Read, Write and Edit (agent knowledge spec, part 3).
   * Always injected: they reach only the run's own place, the organisation and the platform guide, and a run's
   * site gives write, edit and delete only to a run that may change files.
   */
  KNOWLEDGE: {
    SEARCH_KNOWLEDGE: 'search_knowledge',
    READ_KNOWLEDGE:   'read_knowledge',
    WRITE_KNOWLEDGE:  'write_knowledge',
    EDIT_KNOWLEDGE:   'edit_knowledge',
    DELETE_KNOWLEDGE: 'delete_knowledge',
  },

  /**
   * The run's own project's artefacts and status update (hq's placeArtefacts/). Always injected: they reach only the
   * run's own place, and a run's site gives publish and write only to a run that may change files.
   */
  PLACE_ARTEFACT: {
    LIST_ARTEFACTS:   'list_artefacts',
    READ_ARTEFACT:    'read_artefact',
    PUBLISH_ARTEFACT: 'publish_artefact',
    READ_STATUS:      'read_status',
    WRITE_STATUS:     'write_status',
  },

  /**
   * Proposing a skill (skills spec part 5): a draft or a proposal a person reviews, never a live skill. Always
   * injected: it reaches only the run's own place, its person's own space and the organisation's Library.
   */
  SKILL: {
    PROPOSE_SKILL: PROPOSE_SKILL_TOOL,
  },

  /**
   * A conversation's attachments (attachments spec section 6): copying one into the run's own place, its only tool on
   * one. Always injected: hq reaches only the calling worker's conversation and place.
   */
  ATTACHMENT: {
    ATTACHMENT_COPY: ATTACHMENT_COPY_TOOL,
  },

  /**
   * The lead asking the person to add a place to its conversation (agent knowledge spec, part 4): the lead's own
   * conversation tool (conversations/placesSuggest.ts), never a run's, so in no access tier below.
   */
  PLACE: {
    SUGGEST_PLACE: 'suggest_place',
  },

  /**
   * Code work on branches (live preview spec, parts 2 and 3): committing in the run's own copy of its branch, bringing
   * main into it, and merging it when the person asks, declared in core (codeWork/). Given only to a run on a code workspace, so in no access tier below.
   */
  CODE: {
    COMMIT: COMMIT_TOOL_NAME,
    MERGE_INTO_MAIN: MERGE_TOOL_NAME,
    UPDATE_FROM_MAIN: UPDATE_TOOL_NAME,
  },

  /**
   * A live preview's app tools (live preview spec section 4, *The app*), declared in core (livePreview/appTools.ts).
   * Given only to a run on a branch (or `main`) with a live preview, so in no access tier below: starting the live
   * preview is the permission for them, with no *Allow*.
   */
  APPS: {
    START_APP: START_APP_TOOL,
    STOP_APP: STOP_APP_TOOL,
    LIST_APPS: LIST_APPS_TOOL,
    RELOAD_VIEW: RELOAD_VIEW_TOOL,
    SET_AUTO_RELOAD: SET_AUTO_RELOAD_TOOL,
  },

} as const

// ── Access tier views ─────────────────────────────────────────────────────────

/** Always injected — not user-configurable. */
export const ALWAYS_INJECTED_MCP_TOOLS: string[] = [
  SYSTEM_MCP_TOOLS.PLATFORM.PING,
  SYSTEM_MCP_TOOLS.PLATFORM.GET_SITE_INFO,
  // Stops only the calling conversation's own processes, which a sandboxed
  // command cannot signal (served by the site itself, siteTools.ts there)
  SYSTEM_MCP_TOOLS.PLATFORM.STOP_PROCESSES,
  SYSTEM_MCP_TOOLS.TASK.FETCH_MY_QUEUED_TASKS,
  SYSTEM_MCP_TOOLS.TASK.GET_TASK_DETAILS,
  SYSTEM_MCP_TOOLS.TASK.ADD_COMMENT,
  SYSTEM_MCP_TOOLS.TASK.RUN_TASK,
  SYSTEM_MCP_TOOLS.RUN.SET_RESULT,
  SYSTEM_MCP_TOOLS.RUN.ASK_AGENT,
  SYSTEM_MCP_TOOLS.RUN.ASK_QUESTION,
  SYSTEM_MCP_TOOLS.RUN.READ_ANSWERS,
  SYSTEM_MCP_TOOLS.MEMORY.REMEMBER,
  SYSTEM_MCP_TOOLS.MEMORY.FORGET,
  SYSTEM_MCP_TOOLS.MEMORY.RECALL,
  ...Object.values(SYSTEM_MCP_TOOLS.WORKFLOW),
  ...Object.values(SYSTEM_MCP_TOOLS.KNOWLEDGE),
  ...Object.values(SYSTEM_MCP_TOOLS.PLACE_ARTEFACT),
  ...Object.values(SYSTEM_MCP_TOOLS.SKILL),
  ...Object.values(SYSTEM_MCP_TOOLS.ATTACHMENT),
  // Work only on a Computer the run has joined, which start_computer's permission decides (the site serves them itself)
  ...Object.values(SYSTEM_MCP_TOOLS.COMPUTER_WORK),
]

/** Included by default when allowedTools is null. */
export const DEFAULT_ON_MCP_TOOLS: string[] = [
  SYSTEM_MCP_TOOLS.ORG.GET_ORG,
  SYSTEM_MCP_TOOLS.ORG.LIST_TEAMS,
  SYSTEM_MCP_TOOLS.PRODUCT.LIST_PRODUCTS,
  SYSTEM_MCP_TOOLS.PRODUCT.GET_PRODUCT,
  SYSTEM_MCP_TOOLS.PROJECT.LIST_PROJECTS,
  SYSTEM_MCP_TOOLS.PROJECT.LIST_SPACES,
  SYSTEM_MCP_TOOLS.BOARD.LIST_BOARDS,
  SYSTEM_MCP_TOOLS.BOARD.GET_BOARD,
  SYSTEM_MCP_TOOLS.BOARD.RENAME_SPRINT,
  SYSTEM_MCP_TOOLS.MILESTONE.LIST_MILESTONES,
  SYSTEM_MCP_TOOLS.MILESTONE.GET_ROADMAP,
  SYSTEM_MCP_TOOLS.MILESTONE.CREATE_MILESTONE,
  SYSTEM_MCP_TOOLS.MILESTONE.UPDATE_MILESTONE,
  SYSTEM_MCP_TOOLS.TASK.LIST_TASKS,
  SYSTEM_MCP_TOOLS.TASK.CREATE_TASK,
  SYSTEM_MCP_TOOLS.TASK.UPDATE_TASK,
  SYSTEM_MCP_TOOLS.TASK.CHANGE_TASKS,
  SYSTEM_MCP_TOOLS.TASK.ATTACH_FILE,
  SYSTEM_MCP_TOOLS.TASK.SET_TASK_SCHEDULE,
  SYSTEM_MCP_TOOLS.TASK.CREATE_ROUTINE,
  SYSTEM_MCP_TOOLS.TASK.UPDATE_ROUTINE,
  SYSTEM_MCP_TOOLS.AGENT.LIST_AGENTS,
  SYSTEM_MCP_TOOLS.RUN.LIST_ACTIVE_RUNS,
  SYSTEM_MCP_TOOLS.COMPUTER.LIST_COMPUTERS,
  SYSTEM_MCP_TOOLS.COMPUTER.PREVIEW_COMPUTER_APP,
]

/** A person is asked each time, unless an administrator changes it; so it is when allowedTools is null. */
export const ASK_FIRST_MCP_TOOLS: string[] = [SYSTEM_MCP_TOOLS.COMPUTER.START_COMPUTER, SYSTEM_MCP_TOOLS.COMPUTER.RELEASE_COMPUTER]

/** Off by default — must be explicitly granted. */
export const ADMINISTRATIVE_MCP_TOOLS: string[] = [
  SYSTEM_MCP_TOOLS.PRODUCT.CREATE_PRODUCT,
  SYSTEM_MCP_TOOLS.PRODUCT.UPDATE_PRODUCT,
  SYSTEM_MCP_TOOLS.PRODUCT.DELETE_PRODUCT,
  SYSTEM_MCP_TOOLS.PRODUCT.SET_PROJECT_PRODUCTS,
  SYSTEM_MCP_TOOLS.ORG.UPDATE_ORG,
  SYSTEM_MCP_TOOLS.ORG.CREATE_TEAM,
  SYSTEM_MCP_TOOLS.PROJECT.CREATE_PROJECT,
  SYSTEM_MCP_TOOLS.PROJECT.CREATE_SPACE,
  SYSTEM_MCP_TOOLS.BOARD.CREATE_BOARD,
  SYSTEM_MCP_TOOLS.BOARD.FINISH_SPRINT,
  SYSTEM_MCP_TOOLS.BOARD.START_SPRINT,
  SYSTEM_MCP_TOOLS.MILESTONE.DELETE_MILESTONE,
  SYSTEM_MCP_TOOLS.TASK.ARCHIVE_TASK,
  SYSTEM_MCP_TOOLS.TASK.DELETE_TASK,
  SYSTEM_MCP_TOOLS.AGENT.CREATE_AGENT,
  SYSTEM_MCP_TOOLS.AGENT.GENERATE_AGENT_PICTURE,
  SYSTEM_MCP_TOOLS.LIBRARY.LIST_WORKFORCE_TEMPLATES,
  SYSTEM_MCP_TOOLS.LIBRARY.PROPOSE_WORKFORCE_TEMPLATE,
  SYSTEM_MCP_TOOLS.GIT.GET_GITHUB_CONFIG,
]

/** All MCP tool names — used by the runtime layer for translation lookup. */
export const ALL_SYSTEM_MCP_TOOL_NAMES = new Set<string>([
  ...ALWAYS_INJECTED_MCP_TOOLS,
  ...DEFAULT_ON_MCP_TOOLS,
  ...ASK_FIRST_MCP_TOOLS,
  ...ADMINISTRATIVE_MCP_TOOLS,
])

/**
 * Every tool name a workspace cap can meaningfully name — for the workspace
 * settings UI (the tool intersection cap). Combines every MCP tool group in this file with the
 * runtime built-ins (filesystem/bash/web), deduplicated and sorted.
 */
export function listKnownToolNames(): string[] {
  return Array.from(new Set<string>([...ALL_SYSTEM_MCP_TOOL_NAMES, ...ALL_RUNTIME_TOOL_NAMES])).sort()
}

// ── Type ──────────────────────────────────────────────────────────────────────

export type SystemMcpTool =
  | typeof SYSTEM_MCP_TOOLS.PLATFORM[keyof typeof SYSTEM_MCP_TOOLS.PLATFORM]
  | typeof SYSTEM_MCP_TOOLS.ORG[keyof typeof SYSTEM_MCP_TOOLS.ORG]
  | typeof SYSTEM_MCP_TOOLS.PRODUCT[keyof typeof SYSTEM_MCP_TOOLS.PRODUCT]
  | typeof SYSTEM_MCP_TOOLS.PROJECT[keyof typeof SYSTEM_MCP_TOOLS.PROJECT]
  | typeof SYSTEM_MCP_TOOLS.BOARD[keyof typeof SYSTEM_MCP_TOOLS.BOARD]
  | typeof SYSTEM_MCP_TOOLS.MILESTONE[keyof typeof SYSTEM_MCP_TOOLS.MILESTONE]
  | typeof SYSTEM_MCP_TOOLS.RUN[keyof typeof SYSTEM_MCP_TOOLS.RUN]
  | typeof SYSTEM_MCP_TOOLS.TASK[keyof typeof SYSTEM_MCP_TOOLS.TASK]
  | typeof SYSTEM_MCP_TOOLS.AGENT[keyof typeof SYSTEM_MCP_TOOLS.AGENT]
  | typeof SYSTEM_MCP_TOOLS.LIBRARY[keyof typeof SYSTEM_MCP_TOOLS.LIBRARY]
  | typeof SYSTEM_MCP_TOOLS.GIT[keyof typeof SYSTEM_MCP_TOOLS.GIT]
  | typeof SYSTEM_MCP_TOOLS.COMPUTER[keyof typeof SYSTEM_MCP_TOOLS.COMPUTER]
  | typeof SYSTEM_MCP_TOOLS.COMPUTER_WORK[keyof typeof SYSTEM_MCP_TOOLS.COMPUTER_WORK]
  | typeof SYSTEM_MCP_TOOLS.MEMORY[keyof typeof SYSTEM_MCP_TOOLS.MEMORY]
  | typeof SYSTEM_MCP_TOOLS.KNOWLEDGE[keyof typeof SYSTEM_MCP_TOOLS.KNOWLEDGE]
  | typeof SYSTEM_MCP_TOOLS.PLACE_ARTEFACT[keyof typeof SYSTEM_MCP_TOOLS.PLACE_ARTEFACT]
  | typeof SYSTEM_MCP_TOOLS.PLACE[keyof typeof SYSTEM_MCP_TOOLS.PLACE]
  | typeof SYSTEM_MCP_TOOLS.CODE[keyof typeof SYSTEM_MCP_TOOLS.CODE]
  | typeof SYSTEM_MCP_TOOLS.APPS[keyof typeof SYSTEM_MCP_TOOLS.APPS]
