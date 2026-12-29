/**
 * What a turn's tool search also finds (ADR-0193): the platform tools its background work would have and the reply
 * has not, such as making an artefact. A turn may never call one; find_tools answers each marked background work
 * only, with how to use it: start the work and name the tool in the brief. use_tool, or a call by the tool's name,
 * is refused in the same words.
 *
 * The work is started in the turn's place, for the person the turn acts for, under the permissions the turn was
 * minted with, which are a run's in that place (mintTurnCapability.ts, `runPermissions`). So a tool at Never there is
 * never found, as it is never found in the run (findToolsOp.ts, `entriesForRun`); at Ask it stays, since the work
 * asks the person. A workspace's own tool list can narrow a run further at dispatch; hq can't tell that here.
 *
 * Only hq's declarations are searched: the tools the site serves itself (web search, stop_processes) and the
 * harness's file and shell tools are not found this way.
 */
import { ARTEFACT_TOOL_NAMES, type FoundTool } from '@agenthix/core'
import type { OfferedTool, TurnCapability } from '../contract'
import { entriesForRun } from '../../server/controlplane/findToolsOp'
import { isTurnTool } from '../../server/controlplane/turnCaller'
import { capabilityWrites } from '../../artefacts/caller'
import { searchTools, type SearchOptions, type ToolEntry } from '../../tools/search'

/** The tools that start work, the one way a turn reaches its background work's tools. */
export const STARTERS = ['start_work', 'run_task'] as const

/**
 * Where each tool only a run can call is found from a turn: `any` wherever work can be started; `writes` only when
 * the run may write its place's files (a run whose role only reads is not offered it: artefacts/caller.ts,
 * `capabilityWrites`); `taskInProject` only in a task's thread in a project, the one run it works in. `left` is why
 * it is never found from a turn. A tool placed nowhere is never found, and the placement test fails for it.
 */
type Placement = { found: 'any' | 'writes' | 'taskInProject' } | { left: string }

const RUN_ENDS = 'states what a run achieved at its end; there is nothing to brief'
const ANSWERS = 'a run is given what came of its questions when it starts; there is nothing to brief'
const CODE_WORK = "only a run on a code workspace's branch has it, which hq decides at dispatch; the lead briefs code work in its place by its own rules"
const OWN = "the conversation has its own version, which a turn is offered or not by its own rules"
const CONNECTION_ONLY = "a person's own connection's alone; hq refuses it to every run and turn"
const LIVE_APP = 'only a code-work run, or one with a live preview, has it; the lead offers a live preview and briefs app changes by its own rules'

export const BACKGROUND_PLACEMENT: Readonly<Record<string, Placement>> = {
  [ARTEFACT_TOOL_NAMES.new]: { found: 'writes' },
  [ARTEFACT_TOOL_NAMES.open]: { found: 'writes' },
  [ARTEFACT_TOOL_NAMES.show]: { found: 'writes' },
  [ARTEFACT_TOOL_NAMES.copy]: { found: 'writes' },
  [ARTEFACT_TOOL_NAMES.delete]: { found: 'writes' },
  [ARTEFACT_TOOL_NAMES.list]: { found: 'any' },
  // The project's own artefacts and its status update (placeArtefacts/toolOps.ts).
  list_artefacts: { found: 'any' },
  read_artefact: { found: 'any' },
  publish_artefact: { found: 'writes' },
  read_status: { found: 'any' },
  write_status: { found: 'writes' },
  // Copies an attachment into the run's place, so only a run that may write finds it.
  attachment_copy: { found: 'writes' },
  comments_list: { found: 'any' },
  comments_reply: { found: 'any' },
  list_workflows: { found: 'any' },
  propose_workflow: { found: 'any' },
  run_workflow: { found: 'any' },
  workflow_run: { found: 'any' },
  // Withheld from the turn while the organisation has them off (computers/settings.ts).
  list_computers: { found: 'any' },
  start_computer: { found: 'any' },
  release_computer: { found: 'any' },
  preview_computer_app: { found: 'any' },
  computer_in_use: { left: "the site's own question, never an agent's" },
  propose_skill: { found: 'any' },
  set_task_schedule: { found: 'any' },
  create_routine: { found: 'any' },
  update_routine: { found: 'any' },
  // hq answers it only for a task's run in a project (agentConversations/askAgent.ts).
  ask_agent: { found: 'taskInProject' },
  // A run of a task's alone too (questions/runToolOps.ts); a lead asks in its reply.
  ask_question: { found: 'taskInProject' },
  read_answers: { left: ANSWERS },
  set_result: { left: RUN_ENDS },
  // Also in the conversation's own tools (memory/, memory/leadKnowledgeTools.ts): never found as the work's.
  remember: { left: OWN },
  forget: { left: OWN },
  recall: { left: OWN },
  search_knowledge: { left: OWN },
  read_knowledge: { left: OWN },
  write_knowledge: { left: OWN },
  edit_knowledge: { left: OWN },
  delete_knowledge: { left: OWN },
  commit: { left: CODE_WORK },
  update_from_main: { left: CODE_WORK },
  merge_into_main: { left: CODE_WORK },
  start_app: { left: LIVE_APP },
  stop_app: { left: LIVE_APP },
  list_apps: { left: LIVE_APP },
  reload_view: { left: LIVE_APP },
  set_auto_reload: { left: LIVE_APP },
  list_org_task_types: { left: CONNECTION_ONLY },
  create_org_task_type: { left: CONNECTION_ONLY },
  update_org_task_type: { left: CONNECTION_ONLY },
  archive_org_task_type: { left: CONNECTION_ONLY },
  start_artefact_upload: { left: CONNECTION_ONLY },
  list_questions: { left: CONNECTION_ONLY },
  close_question: { left: CONNECTION_ONLY },
  withdraw_question: { left: CONNECTION_ONLY },
  read_working_with_you: { left: CONNECTION_ONLY },
  write_working_with_you: { left: CONNECTION_ONLY },
  record_event: { left: CONNECTION_ONLY },
  list_events: { left: CONNECTION_ONLY },
  report_work: { left: CONNECTION_ONLY },
}

/** The mark a found tool's description starts with. */
export const BACKGROUND_WORK_ONLY = 'Background work only'

function starterWords(starters: readonly string[]): string {
  return starters.length > 1 ? `${starters[0]}; in a task's thread, ${starters[1]}` : starters[0]!
}

/** How to use one: what the mark, the note and the refusal all say. */
export function howToUse(starters: readonly string[], name = 'the tool'): string {
  return `start the work (${starterWords(starters)}) and name ${name} in its brief`
}

/** The refusal of a call of a background work's tool from a reply, through use_tool or by its name. */
export function backgroundOnlyRefusal(name: string, starters: readonly string[]): string {
  return `${name} is a tool of your background work only, not of this reply: to use it, ${howToUse(starters, name)}. Nothing was run.`
}

/** The note of a find_tools answer that found any background work's tool. */
export function backgroundNote(starters: readonly string[]): string {
  return `Tools marked "${BACKGROUND_WORK_ONLY}" are your background work's, not this reply's: to use one, ${howToUse(starters)}. ` +
    "When one does what was asked, never say there is no tool for it."
}

export interface BackgroundTools {
  /** The tools, as the index searches them. */
  entries: ToolEntry[]
  /** The tools that start work this turn is offered: what the answer tells it to call. */
  starters: string[]
}

/** Whether some turn may find this tool as its background work's. */
export const foundFromTurn = (tool: string): boolean => 'found' in (BACKGROUND_PLACEMENT[tool] ?? {})

function placedHere(placement: Placement | undefined, capability: TurnCapability): boolean {
  if (!placement || !('found' in placement)) return false
  if (placement.found === 'writes') return capabilityWrites(capability.permissions)
  if (placement.found === 'taskInProject') return capability.home === 'TASK' && capability.projectId !== null && capability.taskId !== null
  return true
}

/**
 * The tools the turn's background work would have and the turn has not, under the turn's capability. `offered` is
 * the turn's offer as its part has it; `own` the conversation's own tool names. None when the turn answers no one,
 * is a report, or is offered no tool that starts work.
 */
export function backgroundWorkTools(capability: TurnCapability, offered: readonly Pick<OfferedTool, 'name'>[], own: ReadonlySet<string>): BackgroundTools {
  const offeredNames = new Set(offered.map(t => t.name))
  const starters = STARTERS.filter(s => offeredNames.has(s))
  if (capability.trigger === 'REPORT' || !capability.actingUserId || starters.length === 0) return { entries: [], starters: [] }
  const entries = entriesForRun(capability.permissions.neverTools, undefined)
    .filter(e => !isTurnTool(e.name) && !own.has(e.name) && !offeredNames.has(e.name))
    .filter(e => placedHere(BACKGROUND_PLACEMENT[e.name], capability))
  return { entries, starters }
}

/** The most background work's tools one search adds, after the turn's own. */
export const BACKGROUND_AT_MOST = 3

/** The background work's tools that match, each marked and told how to use it. */
export async function findBackgroundTools(query: string, background: BackgroundTools, opts?: SearchOptions): Promise<FoundTool[]> {
  if (background.entries.length === 0) return []
  const found = await searchTools(query, background.entries, { ...opts, limit: BACKGROUND_AT_MOST })
  const mark = `${BACKGROUND_WORK_ONLY}: you can't call it in this reply; ${howToUse(background.starters)}.`
  return found.map(t => ({ ...t, description: `${mark} ${t.description}` }))
}
