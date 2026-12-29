/**
 * What each operation is called with beyond `argsFor` (world.ts), and the two lists a person keeps:
 *
 * - `OPEN_TO`: what a Viewer, or only a Planner, may use, and so answers them as it answers nobody outside. **Adding a
 *   name here is deciding that they may.** Everything else must answer them as it answers someone outside the project.
 * - `NOT_REACHED`: what answers the project's own admin as it answers someone outside, so the comparison proves nothing
 *   for it, and why that is right. A new operation that is not about a project goes here; one that is needs arguments.
 */
import { milestoneAddress } from '../../../projects/planning/milestoneAddress'
import type { ProjectWorld } from './world'

const inProject = (w: ProjectWorld) => ({ ownerType: 'project', ownerId: w.project.id })
const list = (kind: string) => () => ({ kind, text: 'Only for' })
const id = (of: (w: ProjectWorld) => string) => (w: ProjectWorld) => ({ id: of(w) })
const knowledge = (more: Record<string, unknown>) => (w: ProjectWorld) => ({ owner: inProject(w), page: 'index', ...more })
const aFile = (w: ProjectWorld) => ({ space: 'place', loc: inProject(w), path: 'notes.md' })
const aSecret = { value: { text: 'x' }, kind: 'secret', name: 'TOKEN' }
const HASH = 'a'.repeat(64)
const idle = (w: ProjectWorld) => ({ taskId: w.idle.id })
/** The roadmap's filters that `argsFor` names for other operations. */
const unfiltered = () => ({ agentIds: undefined, keep: undefined })
const openTopic = (w: ProjectWorld) => ({ commentId: w.openComment.id, mentions: undefined })

const placeArtefact = (w: ProjectWorld) => ({ artefactId: w.placeArtefact.id })
const aQuestion = (w: ProjectWorld) => ({ questionId: w.question.id })

export const ALSO: Record<string, (w: ProjectWorld) => Record<string, unknown>> = {
  addConversationPlace: w => ({ place: { type: 'project', id: w.project.id } }),
  removeConversationPlace: w => ({ place: { type: 'project', id: w.project.id } }),
  addPlaceSecret: () => ({ ...aSecret, name: 'OTHER' }),
  replacePlaceSecret: () => aSecret,
  turnOffWhatUsesIt: () => aSecret,
  addPlaceEnvironment: () => ({ name: 'Staging' }),
  deletePlaceEnvironment: () => ({ name: 'Default' }),
  setEnvironmentForComputers: () => ({ name: 'Default', on: false }),
  answerMemoryNote: () => ({ answer: 'use', messageId: 'none' }),
  approveWorkflowVersion: () => ({ hash: HASH }),
  declineWorkflowVersion: () => ({ hash: HASH }),
  getPlaceArtefact: placeArtefact, openPlaceArtefact: placeArtefact, deletePlaceArtefact: placeArtefact, restorePlaceArtefact: placeArtefact,
  getQuestion: aQuestion, answerQuestion: aQuestion, dismissQuestion: aQuestion, questionNotForMe: aQuestion, reopenMyQuestion: aQuestion,
  removeEventText: w => ({ eventId: w.event.id }),
  archiveSession: id(w => w.session.id),
  updateSession: id(w => w.session.id),
  getSession: id(w => w.session.id),
  keepComputer: id(w => w.computer.id),
  releaseComputer: id(w => w.computer.id),
  releaseComputerAnyway: id(w => w.computer.id),
  openComputerApp: w => ({ appId: w.computerApp.id }),
  getKnowledgePage: knowledge({ versionId: null }),
  deleteKnowledgePage: knowledge({ versionId: undefined }),
  moveKnowledgePage: knowledge({ from: 'index', to: 'other', baseVersion: 'v' }),
  saveKnowledgePage: knowledge({ content: 'Hello', baseVersion: null }),
  restoreKnowledgeVersion: knowledge({ versionId: 'f'.repeat(40) }),
  searchKnowledgePages: knowledge({ pattern: 'a', scope: 'this' }),
  openFile: w => ({ file: aFile(w) }),
  openFiles: w => ({ files: [aFile(w)] }),
  getFileFacts: w => ({ files: [aFile(w)] }),
  pinItem: w => ({ kind: 'PROJECT', itemId: w.project.id }),
  unpinItem: w => ({ kind: 'PROJECT', itemId: w.project.id }),
  recordOpen: w => ({ kind: 'TASK', itemId: w.task.id }),
  findInPlace: list('BOARD'),
  getPanelList: list('WORKROOM'),
  getModelList: w => ({ owner: 'project', ownerId: w.project.id }),
  setModelList: w => ({ owner: 'project', ownerId: w.project.id, mode: 'ALL', entries: [] }),
  getHomeSignals: () => ({ until: new Date(Date.now() + 3_600_000).toISOString() }),
  turnOnStatusRoutine: () => ({ timezone: 'Europe/London' }),
  getRoutineRunFacts: () => ({ todayFrom: new Date(0).toISOString() }),
  getProjectConversations: () => ({ filter: 'all' }),
  getProjectMemberList: () => ({ filter: 'everyone', sort: 'name' }),
  getTaskReferenceFacts: () => ({ references: ['tasks/WORLD-1'] }),
  getWorkflowRun: w => ({ runId: w.workflowRun.id }),
  stopWorkflowRun: w => ({ runId: w.workflowRun.id }),
  getMemory: () => ({ kind: undefined }),
  runLivePreviewWorkflow: () => ({ kind: 'reload' }),
  setLivePreviewAuto: () => ({ on: true, auto: true }),
  getTeam: id(w => w.team.id),
  getAgentDetail: id(w => w.agent.id),
  getProduct: w => ({ productId: w.product.id }),
  getProductUse: w => ({ productId: w.product.id }),
  setTaskProducts: w => ({ ...idle(w), productIds: [] }),
  getProductBySlug: w => ({ slug: w.product.slug }),
  getProgram: w => ({ programId: w.program.id }),
  getProgramBySlug: w => ({ slug: w.program.slug }),
  getSiteDetail: w => ({ executionSiteId: w.site.id }),
  getEditorView: w => ({ kind: 'place', placeSkillId: w.placeSkill.id }),
  getSpace: w => ({ key: w.space.key }),
  getSpacePeople: w => ({ key: w.space.key }),
  // A task's plan alone: its workspace is the work's, and one that has run is not a Planner's to delete or archive.
  createTask: () => ({ workspaceId: undefined }),
  updateTask: () => ({ workspaceId: undefined }),
  updateTaskPlan: () => ({ milestoneId: undefined, planFinish: '2027-01-04' }),
  moveTask: idle, moveTaskToColumn: idle, archiveTask: idle, unarchiveTask: idle, deleteTask: idle,
  editTaskComment: openTopic, removeTaskComment: openTopic, resolveTaskTopic: openTopic, reopenTaskTopic: openTopic,
  dropOnBoard: w => ({ taskId: w.idle.id, boardId: w.board.id, column: 'DONE' }),
  addTasksToSprint: w => ({ taskIds: [w.idle.id] }),
  removeTasksFromSprint: w => ({ taskIds: [w.task.id] }),
  finishProjectSprint: () => ({ unfinished: 'none' }),
  startProjectSprint: () => ({}),
  findTasks: () => ({ as: 'parent', text: undefined }),
  // Nothing filtered, and nothing just made: each filter is a call of its own (workIn.ts).
  getRoadmap: unfiltered,
  getMilestoneElsewhere: w => ({ address: milestoneAddress(w.milestone.id) }),
  getReleasedMilestones: unfiltered,
  getTimelineRows: w => ({ taskId: w.task.id }),
  addToMilestone: w => ({ taskIds: [w.idle.id] }),
  addSubtasks: w => ({ taskId: w.idle.id, subtaskIds: [w.other.id] }),
  takeOffSubtask: w => ({ taskId: w.task.id, subtaskId: w.other.id }),
  addTaskBlocker: w => ({ taskId: w.idle.id, blockedById: w.task.id }),
  removeTaskBlocker: w => ({ taskId: w.idle.id, blockedById: w.other.id }),
  saveBoardView: () => ({ typeId: undefined, fieldId: undefined }),
  startSprints: () => ({ startDate: '2026-12-14', days: 14 }),
  setSprintLength: () => ({ days: 7 }),
}

const ITS_ROLE = 'Viewers and Planners see the project itself: its name, its people and their own role'
const THE_TASKS = 'Its tasks, as the plan has them'
const THE_BOARDS = "Its boards but the execution board, and their cards with nothing of what an agent is doing"
const THE_SPRINTS = 'Its sprints and their tasks, with nothing of what is at work'
const PLANNING = 'A Planner adds and changes tasks: the fields of the plan, never those of the work'
const PLANNING_IT = 'A Planner changes the plan around the tasks: milestones, sprints and boards'
const SETTLED = "What a task can be given: the project's types, statuses, fields and sprints"
const ACROSS = 'The same, over the projects they were added to; theirs alone where it is Your tasks'
const UNDER_IT = "The projects they see under a product or a program: names, how many tasks, and each task's state; never what is running"
const A_PRODUCT = "The projects they see under a product, its tasks they see counted once, and its plan's cards as the roadmap shows them; never what is running"
const CLOSING = 'A project they have a role in: refused as its Viewer or Planner, not as if it were missing'

export const OPEN_TO: Record<string, { who: 'viewer' | 'planner'; why: string }> = {
  getProjects: { who: 'viewer', why: ITS_ROLE },
  getProjectCards: { who: 'viewer', why: ITS_ROLE },
  getSpaces: { who: 'viewer', why: ITS_ROLE },
  getSpace: { who: 'viewer', why: ITS_ROLE },
  getProjectSpaces: { who: 'viewer', why: ITS_ROLE },
  getProjectPreview: { who: 'viewer', why: ITS_ROLE },
  getProjectPanelRows: { who: 'viewer', why: ITS_ROLE },
  getAgentSkillSet: { who: 'viewer', why: "How many of an agent's projects they can't see the skills of counts this one, by number only" },
  getPersonCard: { who: 'viewer', why: 'The projects two people share, by name' },
  getProject: { who: 'viewer', why: `${THE_TASKS}, its people, agents and boards; not its site, default agent or limits` },
  getProjectByKey: { who: 'viewer', why: `${THE_TASKS}, its people, agents and boards; not its site, default agent or limits` },
  getProjectMembers: { who: 'viewer', why: ITS_ROLE },
  getRoleToAsk: { who: 'viewer', why: "Their own role, and its admins by name, whom they may ask for more; where it has none, the organisation's admins, whom everyone may know" },
  getTasks: { who: 'viewer', why: THE_TASKS },
  getTaskList: { who: 'viewer', why: THE_TASKS },
  getTask: { who: 'viewer', why: THE_TASKS },
  getTaskByKey: { who: 'viewer', why: THE_TASKS },
  getTaskWorkedOnBy: { who: 'viewer', why: 'Nobody: who worked on a task is told to who sees its work' },
  getTaskOnBehalfOf: { who: 'viewer', why: 'Who a task is for, and not who queued it' },
  getTaskFieldValues: { who: 'viewer', why: "A task's custom fields" },
  getTaskComments: { who: 'viewer', why: 'The comments marked open, a reply under an open topic' },
  getTaskActivity: { who: 'viewer', why: 'What changed in the plan, and that a run started or ended' },
  getTaskTypes: { who: 'viewer', why: SETTLED },
  getCustomFields: { who: 'viewer', why: SETTLED },
  getBoardChoices: { who: 'viewer', why: SETTLED },
  getBoards: { who: 'viewer', why: THE_BOARDS },
  getBoard: { who: 'viewer', why: THE_BOARDS },
  getBoardViews: { who: 'viewer', why: THE_BOARDS },
  getBoardView: { who: 'viewer', why: THE_BOARDS },
  getProjectBoards: { who: 'viewer', why: THE_BOARDS },
  getProjectSprints: { who: 'viewer', why: THE_SPRINTS },
  getProjectSprintTasks: { who: 'viewer', why: THE_SPRINTS },
  getSprintPlanning: { who: 'viewer', why: THE_SPRINTS },
  getMilestones: { who: 'viewer', why: 'Its milestones, and the tasks due for each' },
  getMilestoneByKey: { who: 'viewer', why: 'Its milestones, and the tasks due for each' },
  getMilestoneChoices: { who: 'viewer', why: 'What a task may be put on: the milestones of the projects whose tasks they see' },
  getMilestoneElsewhere: { who: 'viewer', why: "A milestone in a project they can't see that a task they see is due for: its name, date, total and those tasks; its key, where they can see it" },
  getMilestoneOutOfSight: { who: 'viewer', why: "Who put what they can't see in a milestone, and how much: no task and no project" },
  getMilestoneActivity: { who: 'viewer', why: 'What was put on a milestone and taken off it, and when it was released' },
  getSubtasks: { who: 'viewer', why: 'How far what is beneath a task is, and those of its subtasks they see' },
  getSubtasksOutOfSight: { who: 'viewer', why: "Who added what they can't see beneath a task, and how many: no task and no project" },
  getRoadmap: { who: 'viewer', why: 'The milestones of the projects whose tasks they see, any those tasks are due for, and their epics and initiatives; an agent may be asked of only where they see the work' },
  getReleasedMilestones: { who: 'viewer', why: 'The same, of those released' },
  getTimelineRows: { who: 'viewer', why: 'What stands under a row of the roadmap over dates, of the tasks they see, and how many more there are' },
  getNoMilestoneTasks: { who: 'viewer', why: 'The tasks they see with no milestone, in no epic or initiative, and the epics and initiatives with none' },
  getOperationalTasks: { who: 'viewer', why: 'The operational tasks they see, open and done, with agents only of projects whose work they see' },
  getRoadmapWork: { who: 'viewer', why: "A project's sprints, with no runs and no start times" },
  getMyWork: { who: 'viewer', why: 'The same of every project they are in, on Home: its next milestone, its tasks by state, and those in progress or next' },
  getProjectOverview: { who: 'viewer', why: 'Its milestones, its tasks by state, and those in progress or next: nothing that runs, failed or waits' },
  getAllTasks: { who: 'viewer', why: ACROSS },
  getAllBoards: { who: 'viewer', why: ACROSS },
  getBoardViewsAcrossProjects: { who: 'viewer', why: ACROSS },
  findInPlace: { who: 'viewer', why: ACROSS },
  pinItem: { who: 'viewer', why: 'A project, a board or a task they see may be pinned' },
  findTasks: { who: 'viewer', why: 'Tasks by name or key, to plan with: those they can open, or, to put under another, those they plan' },
  getTaskBlockers: { who: 'viewer', why: 'What a task waits on: those they can open, and how many more' },
  addTaskComment: { who: 'viewer', why: 'Anyone who sees a task may comment on it' },
  getTaskMentionPeople: { who: 'viewer', why: 'Whom a comment may name: the people added to the project, and who wrote what they can read' },
  editTaskComment: { who: 'viewer', why: "Their own comment; another's they can read is refused as not theirs" },
  removeTaskComment: { who: 'viewer', why: "Their own comment; another's they can read is refused as not theirs" },
  resolveTaskTopic: { who: 'viewer', why: 'Anyone who may comment settles a topic they can read' },
  reopenTaskTopic: { who: 'viewer', why: 'Anyone who may comment opens it again' },
  createTask: { who: 'planner', why: PLANNING },
  updateTask: { who: 'planner', why: PLANNING },
  updateTaskPlan: { who: 'planner', why: PLANNING },
  addSubtasks: { who: 'planner', why: PLANNING },
  takeOffSubtask: { who: 'planner', why: 'Who plans either side takes a subtask off' },
  addTaskBlocker: { who: 'planner', why: PLANNING },
  removeTaskBlocker: { who: 'planner', why: PLANNING },
  moveTask: { who: 'planner', why: PLANNING },
  moveTaskToColumn: { who: 'planner', why: PLANNING },
  dropOnBoard: { who: 'planner', why: PLANNING },
  setTaskFieldValue: { who: 'planner', why: PLANNING },
  archiveTask: { who: 'planner', why: PLANNING },
  unarchiveTask: { who: 'planner', why: PLANNING },
  deleteTask: { who: 'planner', why: 'A Planner deletes a task that has never run and has no conversation' },
  createMilestone: { who: 'planner', why: PLANNING_IT },
  updateMilestone: { who: 'planner', why: PLANNING_IT },
  deleteMilestone: { who: 'planner', why: PLANNING_IT },
  releaseMilestone: { who: 'planner', why: PLANNING_IT },
  reopenMilestone: { who: 'planner', why: PLANNING_IT },
  addToMilestone: { who: 'planner', why: PLANNING },
  takeOffMilestone: { who: 'planner', why: PLANNING_IT },
  startSprints: { who: 'planner', why: PLANNING_IT },
  planNextSprint: { who: 'planner', why: PLANNING_IT },
  setSprintLength: { who: 'planner', why: PLANNING_IT },
  updateProjectSprint: { who: 'planner', why: PLANNING_IT },
  addTasksToSprint: { who: 'planner', why: PLANNING_IT },
  removeTasksFromSprint: { who: 'planner', why: PLANNING_IT },
  finishProjectSprint: { who: 'planner', why: PLANNING_IT },
  startProjectSprint: { who: 'planner', why: PLANNING_IT },
  saveBoardView: { who: 'planner', why: PLANNING_IT },
  updateBoardView: { who: 'planner', why: PLANNING_IT },
  duplicateBoardView: { who: 'planner', why: PLANNING_IT },
  deleteBoardView: { who: 'planner', why: PLANNING_IT },
  getTeams: { who: 'viewer', why: 'How many projects they see a team is in' },
  getTeam: { who: 'viewer', why: 'The projects they see a team is in, by name, and its role there' },
  getProducts: { who: 'viewer', why: UNDER_IT },
  getProduct: { who: 'viewer', why: A_PRODUCT },
  getProductBySlug: { who: 'viewer', why: A_PRODUCT },
  getProjectProducts: { who: 'viewer', why: "The products the project works on, which its tasks may name: part of the plan" },
  setTaskProducts: { who: 'planner', why: PLANNING },
  getPrograms: { who: 'viewer', why: UNDER_IT },
  getProgram: { who: 'viewer', why: UNDER_IT },
  getProgramBySlug: { who: 'viewer', why: UNDER_IT },
  getProjectClosing: { who: 'viewer', why: CLOSING },
  closeProject: { who: 'viewer', why: CLOSING },
  reopenProject: { who: 'viewer', why: CLOSING },
  joinProject: { who: 'viewer', why: 'Refused to everyone; only someone who sees the project is told why' },
  leaveProject: { who: 'viewer', why: 'Anyone with a role may give it up' },
}

const UNREACHED = [
  [
    // What everyone in the organisation sees of it: its agents, teams, products, people, settings and version.
    'getAgent', 'getAgentByHandle', 'getAgentModelLines', 'getAgentPromptPreview',
    'getAgentSkills', 'getAgents', 'getBillingProfileChoices', 'getComputerSettings', 'getDemoInfo', 'getFeatures', 'getFilesPlace',
    'getFleetAccess', 'getGithubAppStatus', 'getHqReadOnly', 'getOnboardingData', 'getOrg', 'getOrgArchiveSetting',
    'getOrgAutomation', 'getOrgIdentity', 'getOrgPeopleToChoose', 'getOrgRunLimits', 
    'getScheduledChangeNotices',
    'getSetupData', 'getSiteConfig', 'getSpacePeople', 'getVersionInfo', 'getVoiceServices',
    'getWorkplacePeople', 'listInworldVoices',
  ],
  [
    // The Library or an agent's own skills: the organisation's, with nothing of a project in it.
    'acceptTaskTemplateProposal', 'getAgentTemplates', 'getAssetContent', 'getAssetCopyNews', 'getAssetCredit',
    'getAssetDiff', 'getAssetHolders', 'getAssetNews', 'getAssetPage', 'getAssetRequestChange', 'getAssetShelf',
    'getAssetVersionChanges', 'getAssetVersions', 'getBuiltInSkills', 'getExistingAgentHandles',
    'getInstalledSkillVersions', 'getLibrary', 'getLibraryAssets', 'getMarketplace', 'getPackageFiles',
    'getSkillDraftCard', 'getSkillLibrary', 'getTaskTemplateProposal', 'getWorkforceTemplate',
    'getWorkforceTemplates', 'installAsset', 'installAssetVersionOnPurpose', 'installSkill', 'previewAssetInstall',
    'rejectTaskTemplateProposal', 'uninstallSkill',
  ],
  [
    // The person's own account, settings, pins, notifications or memory; what of a project reaches one is tested where it does.
    'askForCloudSignIn', 'cancelClaudeLogin', 'changeConnectionPermissions', 'completeClaudeLogin', 'completeSetup', 'createConnection',
    'createPersonalProject', 'dismissCloudOffer', 'dismissNotification', 'dismissPledge', 'exchangeMobileAuthToken',
    'forgetMemoryItem', 'generateMobileAuthToken', 'getMemory', 'getMemoryChoices', 'getMyClaudeSubscription',
    'getMyCloudOffers', 'getMyCloudSignIn', 'getMyConnections', 'getMyGitHubAccounts', 'getMyModelAccess',
    'getMyPersonalProject', 'getMyPhones', 'getMyPledge', 'getMyRunsGoingCount', 'getMyStorageSite',
    'getNotifications', 'getPanelList', 'getPins', 'getPledgeCard', 'getPrimaryAgent', 'getSetupResume',
    'getUserSettings', 'getWhereHqRuns', 'getWorkingWithYou', 'markNotificationsRead', 'previewVoice', 'proveMyself', 'recordOpen',
    'removeMyClaudeSubscription', 'renewConnection', 'reorderPins', 'reportSpeechSession', 'revokeConnection',
    'savePictures', 'saveWorkingWithYou', 'setMemoryScope', 'setMyTimezone', 'setPrimaryAgent', 'setWebSearchKey', 'signOutPhone',
    'startClaudeLogin', 'syncBrowserTimezone', 'unpinItem', 'updateUserSettings',
  ],
  [
    // Names something inside what its conversation, workflow, live preview or storage holds, and there is none here; the check on what holds it is proven by its other operations.
    'answerAgentJoinRequest', 'answerLivePreviewQuestion', 'approveWorkflowVersion', 'copyAttachmentTo',
    'declineWorkflowVersion', 'getAttachmentLink', 'openConversationAttachment', 'openLiveApp',
    'restoreKnowledgeVersion', 'shareConversationFile',
  ],
  [
    // Refused to everyone.
    'addConversationPlace', 'removeConversationPlace',
  ],
]

export const NOT_REACHED: ReadonlySet<string> = new Set(UNREACHED.flat())

/** Refused before any project is looked at: an organisation's or the fleet's own, whoever the person is in a project. */
export const ORGANISATION_ONLY = /requires the (ADMIN|MEMBER) (or higher )?role|[Aa]dmin access required|organisation admin|organisation administrator|for (the )?administrators|administrators and Library maintainers|space's admins|Test Space's admins|[Ff]leet admin/
