/**
 * How each tool's reads are named (adr-0206; the unit's collaboration spec, section 6, and safeguards, sections 1
 * and 2). Whether a reply or a tool's result is kept from a member rests on hq knowing
 * every place a call read. So every tool an agent can call says here which of a closed set of ways that is known,
 * and toolReads.test.ts fails for a tool that is registered and not placed here.
 *
 * **A tool that is not placed is not run where a turn is cut to a part** (coordinator/partTools.ts): what it would
 * read is unknown, and an unknown source is treated as one nobody else can access, never as no place.
 *
 * Two tables: what a conversation's turn can call (`TOOL_READS`), and what only an agent's run can reach on the data
 * path (`RUN_ONLY_READS`). A run's result is labelled with the place its operation was admitted in, so for a run the
 * question is whether a tool can reach wider than that place.
 */
import { FIND_TOOLS, USE_TOOL } from '@agenthix/core'
import type { ListenerToolName } from '../voice/listener/tools'

/**
 * - `checked`: every place it reads passes the control plane's place checks, which note it for the call
 *   (server/controlplane/authorize.ts, runProjectScope.ts), or the operation notes it itself (placesRead.ts).
 * - `names`: its own answer names the places it came from (`sourcePlaces` on its outcome).
 * - `part`: it reads only this conversation's own records, through the calling turn's part filter (members/parts.ts).
 * - `organisation`: it reads only what every person in the organisation may read (its structure, its library), which
 *   belongs to no place.
 * - `nothing`: it gives back only what the caller passed it and fixed words; work it starts reports on its own.
 * - `asker`: it reads what is one person's alone and is no record of a place (memory, the opener's list of places):
 *   never offered or run where more than one person reads the part.
 */
export const TOOL_READ_KINDS = ['checked', 'names', 'part', 'organisation', 'nothing', 'asker'] as const
export type ToolReads = (typeof TOOL_READ_KINDS)[number]

/** Every tool a conversation's turn can call: the control plane's quick tools, the lean editors, and its own tools. */
export const TOOL_READS: Readonly<Record<string, ToolReads>> = {
  // The control plane, read (server/controlplane/connectionGroups.ts)
  get_org: 'organisation',
  list_agents: 'organisation',
  list_teams: 'organisation',
  list_products: 'organisation',
  get_github_config: 'organisation',
  list_workforce_templates: 'organisation',
  list_projects: 'checked',
  list_spaces: 'checked',
  create_space: 'checked',
  list_boards: 'checked',
  get_board: 'checked',
  list_milestones: 'checked',
  // Named for no project, it marks every project its person reads (roadmapOp.ts).
  get_roadmap: 'checked',
  list_tasks: 'checked',
  get_task_details: 'checked',
  list_active_runs: 'checked',
  get_product: 'checked',
  set_project_products: 'checked',
  // The control plane, change tasks: each loads its task, board or project through the place checks
  update_task: 'checked',
  plan_task: 'checked',
  create_task: 'checked',
  change_tasks: 'checked',
  archive_task: 'checked',
  delete_task: 'checked',
  attach_file: 'checked',
  add_comment: 'checked',
  finish_sprint: 'checked',
  start_sprint: 'checked',
  rename_sprint: 'checked',
  create_milestone: 'checked',
  update_milestone: 'checked',
  delete_milestone: 'checked',
  create_board: 'checked',
  // The control plane, manage: each acts on the whole organisation under its role floor, and gives back what it made
  propose_workforce_template: 'organisation',
  update_org: 'organisation',
  create_team: 'organisation',
  create_product: 'organisation',
  update_product: 'organisation',
  delete_product: 'organisation',
  create_project: 'organisation',
  create_agent: 'organisation',
  generate_agent_picture: 'organisation',
  // The conversation's own tools (work/registry.ts)
  start_work: 'nothing',
  run_task: 'checked',
  open_board: 'checked',
  answer_approval: 'part',
  cancel_operation: 'part',
  recall: 'asker',
  remember: 'asker',
  forget: 'asker',
  used_memory: 'asker',
  search_knowledge: 'names',
  read_knowledge: 'names',
  write_knowledge: 'names',
  edit_knowledge: 'names',
  delete_knowledge: 'names',
  suggest_place: 'asker',
  offer_live_preview: 'names',
  ledger: 'part',
  expand: 'part',
  messages: 'part',
  offer_new_conversation: 'nothing',
  keep_listening: 'nothing',
  set_listening_style: 'nothing',
  // The tool search: the definitions of the tools the turn is offered, cut as the offer is
  [FIND_TOOLS]: 'nothing',
  [USE_TOOL]: 'nothing',
}

/**
 * How a tool only a run reaches is held to the place its operation was admitted in:
 * - `checked`: the control plane's place checks confine it to the run's project, or, for a chat in its person's own
 *   storage, to that person's projects, whose result is then labelled with that person's own space.
 * - `run`: the operation reaches only the calling run's own things, taken from its signed capability: its run and
 *   session, its place's knowledge and workflows, its branch, its live preview, its conversation's channel.
 * - `asker`: memory, by its one principal rule (memory/principal.ts): none for a run that serves a conversation more
 *   than one person is in.
 */
export const RUN_READ_KINDS = ['checked', 'run', 'asker'] as const
export type RunReads = (typeof RUN_READ_KINDS)[number]

export const RUN_ONLY_READS: Readonly<Record<string, RunReads>> = {
  // A person's connection's alone: refused to every run (server/controlplane/orgTaskTypeOps.ts). An organisation's
  // task type belongs to no place and holds no project's data.
  list_org_task_types: 'checked',
  create_org_task_type: 'checked',
  update_org_task_type: 'checked',
  archive_org_task_type: 'checked',
  // A person's connection's alone too (placeArtefacts/toolOps.ts).
  start_artefact_upload: 'checked',
  // And these (questions/toolOps.ts, workingWithYou/toolOps.ts, events/toolOps.ts, projects/holder/report.ts).
  list_questions: 'checked',
  close_question: 'checked',
  withdraw_question: 'checked',
  read_working_with_you: 'checked',
  write_working_with_you: 'checked',
  record_event: 'checked',
  list_events: 'checked',
  report_work: 'checked',
  // Start work, and the two withdrawn from agents
  run_task: 'checked',
  set_task_schedule: 'checked',
  create_routine: 'checked',
  update_routine: 'checked',
  fetch_my_queued_tasks: 'checked',
  tick_subtask: 'checked',
  // Memory
  remember: 'asker',
  forget: 'asker',
  recall: 'asker',
  // The run's own
  set_result: 'run',
  // An agent conversation: it gives back only fixed words, and its answer reaches the run only by a wake (agentConversations/)
  ask_agent: 'run',
  // Its own task's questions to people, and what came of them (questions/runToolOps.ts)
  ask_question: 'run',
  read_answers: 'run',
  search_knowledge: 'run',
  read_knowledge: 'run',
  write_knowledge: 'run',
  edit_knowledge: 'run',
  delete_knowledge: 'run',
  list_workflows: 'run',
  propose_workflow: 'run',
  run_workflow: 'run',
  workflow_run: 'run',
  list_computers: 'run',
  preview_computer_app: 'run',
  start_computer: 'run',
  release_computer: 'run',
  computer_in_use: 'run',
  propose_skill: 'run',
  attachment_copy: 'run',
  commit: 'run',
  merge_into_main: 'run',
  update_from_main: 'run',
  start_app: 'run',
  stop_app: 'run',
  list_apps: 'run',
  reload_view: 'run',
  set_auto_reload: 'run',
  artefact_new: 'run',
  artefact_open: 'run',
  artefact_show: 'run',
  artefact_list: 'run',
  artefact_copy: 'run',
  artefact_delete: 'run',
  // Its place's own artefacts and status update (placeArtefacts/toolCaller.ts)
  list_artefacts: 'run',
  read_artefact: 'run',
  publish_artefact: 'run',
  read_status: 'run',
  write_status: 'run',
  comments_list: 'run',
  comments_reply: 'run',
  [FIND_TOOLS]: 'run',
}

/**
 * The light model's tools while a person speaks (voice/listener/tools.ts): each is its own choice of what to do next,
 * and none reads anything of hq's. What it was given to choose from is read once, for the main part
 * (voice/listening/reads.ts).
 */
export const LISTENER_TOOL_READS: Readonly<Record<ListenerToolName, 'nothing'>> = {
  keep_listening: 'nothing',
  acknowledge: 'nothing',
  invite: 'nothing',
  close_turn: 'nothing',
  hand_over: 'nothing',
}

/**
 * How a conversation tool's description is built. A description is given to the model on every turn, with the
 * asker's authority, so one that reads anything is a read like any other and says here how it is held to the part:
 * - `static`: fixed words, the same for every turn; it reads nothing (toolDescriptions.test.ts runs each against a
 *   database that refuses every read).
 * - `part`: it lists this conversation's own work, through the calling turn's part filter.
 * - `places`: it lists the places the asker and the agent share, by key and name, so work can be handed to one; the
 *   workspaces only of places every reader of the part can access (describedPlaces.ts); and the models the asker may
 *   name.
 * - `models`: fixed words for the kind of conversation, and the models the asker may name.
 */
export const DESCRIPTION_READ_KINDS = ['static', 'part', 'places', 'models'] as const
export type DescriptionReads = (typeof DESCRIPTION_READ_KINDS)[number]

export const DESCRIPTION_READS: Readonly<Record<string, DescriptionReads>> = {
  start_work: 'places',
  create_task: 'places',
  run_task: 'models',
  answer_approval: 'part',
  cancel_operation: 'part',
  open_board: 'static',
  recall: 'static',
  remember: 'static',
  forget: 'static',
  used_memory: 'static',
  search_knowledge: 'static',
  read_knowledge: 'static',
  write_knowledge: 'static',
  edit_knowledge: 'static',
  delete_knowledge: 'static',
  suggest_place: 'static',
  offer_live_preview: 'static',
  ledger: 'static',
  expand: 'static',
  messages: 'static',
  offer_new_conversation: 'static',
  keep_listening: 'static',
  set_listening_style: 'static',
}

/** How a tool only a run can call is kept to its place; null for one nobody placed. */
export function runReadsOf(tool: string): RunReads | null {
  return Object.prototype.hasOwnProperty.call(RUN_ONLY_READS, tool) ? RUN_ONLY_READS[tool]! : null
}

/** How a turn's tool names what it reads; null for a tool nobody placed. */
export function readsOf(tool: string): ToolReads | null {
  return Object.prototype.hasOwnProperty.call(TOOL_READS, tool) ? TOOL_READS[tool]! : null
}
