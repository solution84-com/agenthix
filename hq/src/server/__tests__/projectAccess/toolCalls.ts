/** `calls.ts`'s lists for the agent's tools, and the rooms a Viewer and a Planner may be in. */
import type { ProjectWorld } from './world'

/** The tools that act in a run's own place, and take the run that calls them. */
export const OWN_RUN: ReadonlySet<string> = new Set([
  'artefact_copy', 'artefact_delete', 'artefact_list', 'artefact_new', 'artefact_open', 'artefact_show',
  'list_artefacts', 'read_artefact', 'publish_artefact', 'read_status', 'write_status',
  'comments_list', 'comments_reply', 'commit', 'delete_knowledge', 'edit_knowledge', 'list_apps',
  'computer_in_use', 'list_computers', 'list_workflows', 'merge_into_main', 'propose_skill', 'preview_computer_app', 'propose_workflow', 'read_knowledge',
  'release_computer', 'reload_view', 'run_workflow', 'search_knowledge', 'set_auto_reload', 'start_app', 'start_computer', 'stop_app',
  'update_from_main', 'workflow_run', 'write_knowledge',
])

/** A task's plan alone, so what stops a Planner is never a field of the work: that is `planWrites`' to prove. */
const idle = (w: ProjectWorld) => ({ taskId: w.idle.id })
const aPage = { files: [{ path: 'index.html', text: 'Hello' }], uploadId: undefined, version: undefined, entry: undefined }
export const TOOL_ALSO: Record<string, (w: ProjectWorld) => Record<string, unknown>> = {
  create_task: () => ({ workspaceId: undefined, milestoneId: undefined, sprintId: undefined }),
  update_task: w => ({ ...idle(w), workspaceId: undefined, milestoneId: undefined }),
  change_tasks: w => ({ taskIds: [w.idle.id], workspaceId: undefined }),
  archive_task: idle,
  delete_task: idle,
  list_tasks: () => ({ typeId: undefined, state: undefined, sprintId: undefined, optionId: undefined }),
  get_product: w => ({ productId: w.product.id }),
  finish_sprint: () => ({ unfinished: 'none' }),
  start_sprint: () => ({}),
  read_artefact: w => ({ id: w.placeArtefact.id, file: undefined }),
  publish_artefact: () => ({ id: undefined, ...aPage }),
  read_status: () => ({ file: undefined }),
  write_status: () => aPage,
  report_work: w => ({ ...idle(w), state: 'running', where: undefined, link: undefined }),
  create_board: () => ({ typeId: undefined, fieldId: undefined, sprintId: undefined, agentId: undefined }),
}

const THEMSELVES = ', by their own connection or an agent in their own space; never by a run or a turn in the project'
const SEES = `Its tasks, as the plan has them${THEMSELVES}`
const PLANS = `The plan's fields of a task, its milestones, sprints and boards${THEMSELVES}`
export const TOOLS_OPEN_TO: Record<string, { who: 'viewer' | 'planner'; why: string }> = {
  list_projects: { who: 'viewer', why: 'The projects they were added to, by name' },
  get_product: { who: 'viewer', why: 'The projects they see under a product, with nothing of what is running' },
  list_tasks: { who: 'viewer', why: SEES },
  get_task_details: { who: 'viewer', why: SEES },
  list_boards: { who: 'viewer', why: SEES },
  get_board: { who: 'viewer', why: SEES },
  list_milestones: { who: 'viewer', why: SEES },
  get_roadmap: { who: 'viewer', why: SEES },
  add_comment: { who: 'viewer', why: "Theirs by their own connection, or an agent's for them in a chat only they are in; never by a run" },
  create_task: { who: 'planner', why: PLANS },
  update_task: { who: 'planner', why: PLANS },
  change_tasks: { who: 'planner', why: PLANS },
  archive_task: { who: 'planner', why: PLANS },
  create_milestone: { who: 'planner', why: PLANS },
  update_milestone: { who: 'planner', why: PLANS },
  delete_milestone: { who: 'planner', why: PLANS },
  create_board: { who: 'planner', why: PLANS },
  finish_sprint: { who: 'planner', why: PLANS },
  start_sprint: { who: 'planner', why: PLANS },
  rename_sprint: { who: 'planner', why: PLANS },
  delete_task: { who: 'planner', why: 'One that has never run and has no conversation' },
}

export const TOOL_NOT_REACHED: ReadonlySet<string> = new Set([
  // What everyone in the organisation sees of it, or a search over the tools themselves.
  'find_tools', 'get_github_config', 'get_org', 'list_agents', 'list_org_task_types', 'list_products', 'list_spaces', 'list_teams', 'list_workforce_templates',
  // A run's memory of its own person, its own stated result, and the queue of the agent itself.
  'fetch_my_queued_tasks', 'forget', 'recall', 'remember', 'set_result',
  // Only a conversation's run, or a task's, has these: what they reach is that conversation's, or the run's own place.
  'artefact_copy', 'artefact_delete', 'artefact_list', 'artefact_new', 'artefact_open', 'artefact_show', 'ask_agent', 'ask_question', 'comments_list', 'comments_reply',
  'edit_knowledge', 'propose_skill', 'run_workflow', 'search_knowledge',
  // The person's own two texts, and what their own connection asked: questions/__tests__/questions.integration.test.ts holds those.
  'close_question', 'withdraw_question', 'read_answers', 'read_working_with_you', 'write_working_with_you',
])

/** Open comments as they are written, and that something on a board moved: no run, and nothing of one (access.md A8). */
export const ROOMS_OPEN_TO: ReadonlySet<string> = new Set(['plan:', 'board:'])
