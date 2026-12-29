import {
  useQuery, getProjectByKey, getProjectMembers, getProjectPanelRows, getProjectActiveRuns, getAgents, getMyStorageSite,
} from 'wasp/client/operations'
import { useAuth } from 'wasp/client/auth'
import type { ProjectAgent } from '@agenthix/ui/projects'
import type { Place, PlaceAgent, PlaceToolGroup } from '../../places/placeTypes'
import { ProjectTasksPage } from '../pages/ProjectTasksPage'
import { ProjectBoardsPage } from '../pages/ProjectBoardsPage'
import { SprintsTool } from '../sprints/SprintsTool'
import { ProjectSettingsPage } from '../pages/ProjectSettingsPage'
import { filesToolGroup, useFilesToolCounts } from '../../storage/pages/filesToolGroup'
import type { FilesToolCounts } from '../../storage/pages/filesToolCounts'
import { usePlaceFileLinks } from '../../storage/pages/usePlaceFileLinks'
import { ProjectRunsTool } from '../../runs/pages/ProjectRunsTool'
import { WorkroomTool } from '../workroom/WorkroomTool'
import { RoutinesTool } from '../routines/RoutinesTool'
import { ProjectOverview } from './ProjectOverview'
import { memberAliases, teamRows, type PanelRows } from './teamRows'
import { ProjectAutomationTool } from './projectToolViews'
import { retryUnlessDenied } from './retryUnlessDenied'
import { boardsCount, runsCount, tasksCount } from './projectPlaceCounts'
import { useComputersTool } from '../../computers/pages/useComputersTool'
import { useWorkflowsTool } from '../../workflows/pages/useWorkflowsTool'
import { useSecretsTool } from '../../secrets/pages/useSecretsTool'
import { useGitHubTool } from '../../github/components/useGitHubTool'
import type { PlaceTool } from '../../places/placeTypes'
import { chatLinkedTools, spacePlaceFields } from '../../chat/chatPlace'
import { useSkillsTool } from '../../assets/pages/place/useSkillsTool'
import { ProjectRunControls } from './ProjectRunControls'
import { PERSONAL_SECTION_ORDER, projectPlaceKind, type ProjectPlaceKind } from './placeKind'
import { projectFacts } from './projectPlaceFacts'
import { ClosedBanner } from '../screen/ClosingProject'
import { FilesAwayNotice } from './FilesAwayNotice'
import { WaitNotice } from './WaitNotice'
import { unreachedWords, waitWords } from './waitWords'
import type { ProjectLockShown, SiteChangeShown } from '@agenthix/core'
import { RecordWorkroomOpen, useRecordProjectOpen } from './recordPlaceOpen'
import { useProjectSpace, type ProjectSpaceRef } from '../screen/useProjectSpace'
import { whenLine } from '../screen/projectDays'
import { RoadmapTool } from '../planning/components/roadmap/RoadmapTool'
import { ROADMAP_SECTION } from '../planning/paths'
import { EventsTool } from '../../events/components/EventsTool'
import { StatusUpdateTool } from '../../placeArtefacts/components/StatusUpdateTool'

/** So that a notice of what its runs wait for comes and goes by itself on an open page. */
const WAITS_POLL_MS = 60_000

/** What the place reads from `getProjectByKey`, cast at the boundary. */
export interface ProjectPlaceData {
  id: string
  name: string
  key: string
  description: string | null
  /** Set on a personal project: only its owner uses it, with any agent, as themselves. */
  personalOwnerId: string | null
  /** Your space: drawn at `/space`, its storage the person's own. */
  personalSpace?: boolean
  defaultAgentId: string | null
  accessLevel: 'OPEN' | 'PRIVATE' | 'SPACE'
  lead: { userId: string; username: string } | null
  /** `warning`: its machine is nearly out of disk or memory, in a sentence (spec §10). */
  executionSite: { id: string; label: string; warning?: string | null; filesAway?: { since: string; machine?: string }; lock?: ProjectLockShown; change?: SiteChangeShown } | null
  product: { id: string; name: string; slug: string } | null
  products?: Array<{ id: string; name: string; slug: string }>
  tasks: { state?: string | null; runState: string | null; archived?: boolean; doneAt?: Date | string | null }[]
  /** Its board rows: a saved board has `view`; one without is a deprecated board that owned its tasks. */
  boards: { id: string; view?: unknown }[]
  agents: (ProjectAgent & { agent: ProjectAgent['agent'] & { avatarUrl: string | null } })[]
  startsOn?: Date | string | null
  finishesOn?: Date | string | null
  /** Set while it is closed (spaces spec S18): every screen of it is read-only and says so. */
  closedAt?: Date | string | null
  /** False for a Viewer, a Planner or someone it is only open to: they have its tasks, and nothing of its work. */
  seesWork?: boolean
}

type Member = { userId: string; role: 'ADMIN' | 'MEMBER' }

/** A project's sections after Overview and Conversations (spec §7). */
const PROJECT_SECTION_ORDER = [
  'status', 'roadmap', 'tasks', 'boards', 'sprints', 'events', 'workroom', 'runs', 'computers', 'routines', 'automation', 'workflows', 'skills', 'files', 'artefacts', 'knowledge', 'workspaces', 'members', 'github', 'secrets', 'settings',
]

/** The sections of each kind of project place, in order (Your space and a personal project share one menu). */
/** Talk about it, in its screen bar; nothing in a closed project, where nothing new is started (tasks.md T5b). */
export function projectTalkLabel(project: { name: string; closedAt?: Date | string | null }): string {
  return project.closedAt ? '' : `Talk about ${project.name}`
}

export function sectionOrderOf(kind: ProjectPlaceKind): string[] {
  return kind === 'shared' ? PROJECT_SECTION_ORDER : PERSONAL_SECTION_ORDER
}

/** What the tools of Your space differ by: its files are the person's own, on the site that holds them. */
type SpaceExtra = { userId: string; siteLabel: string | null }

export function projectTools(project: ProjectPlaceData, extra: {
  isProjectAdmin: boolean
  /** Set for Your space. */
  space?: SpaceExtra
  runs: unknown[] | undefined
  filesCounts: FilesToolCounts
  computers?: PlaceTool
  workflows: PlaceTool | undefined
  skills: PlaceTool | undefined
  secrets: PlaceTool | undefined
  github: PlaceTool | undefined
}): PlaceToolGroup[] {
  const personal = !!project.personalOwnerId
  const { space } = extra
  // Your space is drawn at `/space`, where no address names its project.
  const keyed = space ? project.key : undefined
  const tasks = tasksCount(project.tasks)
  const runs = runsCount(extra.runs)
  const work: PlaceToolGroup = {
    label: 'Work',
    tools: [
      // Your space's is the person's own, across their projects; someone who has only the tasks has none (access.md A7).
      ...(project.seesWork === false ? [] : [{
        id: 'status', label: 'Status update',
        render: () => <StatusUpdateTool projectId={space ? undefined : project.id} place={{ key: space ? null : project.key }} agentsSection={personal ? 'agents' : 'members'} />,
      }]),
      { id: ROADMAP_SECTION, label: 'Roadmap', render: () => <RoadmapTool projectId={project.id} /> },
      { id: 'tasks', label: 'Tasks', count: tasks, render: () => <ProjectTasksPage projectKey={keyed} /> },
      { id: 'boards', label: 'Boards', count: String(boardsCount(project.boards, project.seesWork !== false)), render: () => <ProjectBoardsPage projectKey={keyed} /> },
      ...(personal ? [] : [{ id: 'sprints', label: 'Sprints', render: () => <SprintsTool projectKey={project.key} workroomHref={`/projects/${encodeURIComponent(project.key)}?tool=workroom`} /> }]),
      ...(project.seesWork === false ? [] : [{ id: 'events', label: 'Events', render: () => <EventsTool projectId={project.id} projectName={space ? 'your space' : project.name} /> }]),
    ],
  }
  const agentsAtWork: PlaceToolGroup = {
    label: 'Agents at work',
    tools: [
      // The Workroom is the live view, so it carries the running count; Runs is the history.
      ...(personal ? [] : [{
        id: 'workroom', label: 'Workroom', count: runs, tone: runs ? 'live' as const : undefined,
        render: () => <WorkroomTool projectId={project.id} projectKey={project.key} projectName={project.name} isProjectAdmin={extra.isProjectAdmin} />,
      }]),
      { id: 'runs', label: 'Runs', count: personal ? runs : undefined, tone: personal && runs ? 'live' : undefined, render: () => <>{space && <RecordWorkroomOpen projectId={project.id} />}<ProjectRunsTool projectKey={project.key} personal={personal} /></> },
      ...(extra.computers ? [extra.computers] : []),
      {
        id: 'routines', label: 'Routines',
        render: () => (space
          ? <RoutinesTool projectId={project.id} projectKey={project.key} placeName="Your space" place={{ key: null }} space />
          : <RoutinesTool projectId={project.id} projectKey={project.key} placeName={project.name} place={{ key: project.key }} />),
      },
      {
        id: 'automation',
        label: 'Automation',
        render: () => <ProjectAutomationTool projectId={project.id} isProjectAdmin={extra.isProjectAdmin} />,
      },
      ...(extra.workflows ? [extra.workflows] : []),
      ...(extra.skills ? [extra.skills] : []),
    ],
    footer: space ? <ProjectRunControls projectId={project.id} isProjectAdmin personal /> : undefined,
  }
  const settings: PlaceToolGroup = {
    label: null,
    tools: [
      ...(extra.github && !personal ? [extra.github] : []),
      ...(extra.secrets ? [extra.secrets] : []),
      { id: 'settings', label: 'Settings', render: () => <ProjectSettingsPage projectKey={project.key} /> },
    ],
  }
  // A personal project has storage of its own, on the site that holds the person's, and one member for good; Your
  // space works in the person's own storage.
  if (project.seesWork === false) return [work]
  return [
    work,
    agentsAtWork,
    filesToolGroup({
      owner: space ? { ownerType: 'user', ownerId: space.userId } : { ownerType: 'project', ownerId: project.id },
      siteLabel: space ? space.siteLabel : project.executionSite?.label ?? null,
      counts: extra.filesCounts,
      personal,
      // Your space keeps none of its own; what its conversations made is in Your artefacts.
      artefactsOf: space ? undefined : project.id,
    }),
    settings,
  ]
}

/** Its space and its dates, or when it was closed, the Overview's line of facts (spaces screens N20). */
function overviewFacts(space: ProjectSpaceRef | null | undefined, project: ProjectPlaceData): string[] {
  const name = space ? (space.kind === 'PERSON' ? 'Your space' : space.name) : null
  return [...(name ? [name] : []), whenLine(project)]
}

/**
 * A project as a place (spec §6, §7): its facts, its tools with their counts, the order of its sections, and the agents
 * its conversations may talk to — the project's own. A personal project and Your space (the personal project behind
 * Chat) are drawn the same way, less what concerns other people; Your space works in the person's own storage.
 */
export function useProjectPlace(key: string | undefined) {
  const read = useQuery(getProjectByKey, key ? { key } : undefined, { enabled: !!key, retry: retryUnlessDenied, refetchInterval: WAITS_POLL_MS })
  const project: ProjectPlaceData | undefined = read.data
  const projectId = project?.id
  const kind = project ? projectPlaceKind(project) : undefined
  const personal = kind === 'personal' || kind === 'space'
  const ownerId = kind === 'space' ? project?.personalOwnerId ?? undefined : undefined
  const { data: authUser } = useAuth()
  // What is asked of its work is asked only for who reads it (access.md A7): to anyone else it is refused.
  const withWork = project?.seesWork === false ? undefined : project

  const waits = project && waitWords(project)

  const { data: members } = useQuery(getProjectMembers, projectId ? { projectId } : undefined, { enabled: !!projectId && !personal })
  const { data: panelRows } = useQuery(getProjectPanelRows, projectId ? { projectId } : undefined, { enabled: !!projectId && !personal })
  const { data: runs } = useQuery(getProjectActiveRuns, withWork ? { projectId: withWork.id } : undefined, { enabled: !!withWork })
  // A personal project's conversations are the person's own, with any agent (spec §7).
  const { data: allAgents } = useQuery(getAgents, undefined, { enabled: personal })
  const { data: storageSite } = useQuery(getMyStorageSite, undefined, { enabled: kind === 'space' })
  usePlaceFileLinks()
  const filesCounts = useFilesToolCounts(ownerId ? { ownerType: 'user', ownerId } : withWork ? { ownerType: 'project', ownerId: withWork.id } : undefined)
  const storagePlace = ownerId ? { type: 'user' as const, id: ownerId } : withWork ? { type: 'project' as const, id: withWork.id } : undefined
  const computers = useComputersTool(kind === 'space' ? undefined : withWork?.id)
  const workflows = useWorkflowsTool(storagePlace)
  const secrets = useSecretsTool(storagePlace)
  const skills = useSkillsTool(withWork ? {
    projectId: withWork.id,
    name: kind === 'space' ? 'Your space' : withWork.name,
    isSpace: kind === 'space',
    agents: (personal ? (allAgents ?? []).map((a) => ({ id: a.id, name: a.name })) : withWork.agents.map((a) => ({ id: a.agent.id, name: a.agent.name }))),
  } : undefined)
  const github = useGitHubTool(kind === 'shared' ? withWork : undefined)
  const { space: projectSpace } = useProjectSpace(projectId)
  useRecordProjectOpen(project)

  if (!project || !kind) return { project, place: undefined, read }

  // A personal project's one member is its person, as its admin, for good.
  const administers = personal
    ? project.personalOwnerId === authUser?.id
    : !!(members as Member[] | undefined)?.some((m) => m.userId === authUser?.id && m.role === 'ADMIN')
  // A closed project is read-only for its admins too (S18): Reopen, in its banner and Settings, is theirs.
  const isProjectAdmin = administers && !project.closedAt
  const isMember = personal ? administers : !!(members as Member[] | undefined)?.some((m) => m.userId === authUser?.id)
  const agents: PlaceAgent[] = personal
    ? (allAgents ?? []).map((a) => ({ id: a.id, name: a.name, avatarUrl: a.avatarUrl }))
    : project.agents.map((a) => ({ id: a.agent.id, name: a.agent.name, avatarUrl: a.agent.avatarUrl }))
  const defaultAgent = project.agents.find((a) => a.agentId === project.defaultAgentId)?.agent.name
  const basePath = `/projects/${project.key}`
  const site = storageSite as { id: string; label: string } | null | undefined
  const space = kind === 'space' && ownerId ? { userId: ownerId, siteLabel: site?.label ?? null } : undefined

  const place: Place = {
    basePath,
    homePath: basePath,
    breadcrumbs: [{ label: 'Projects', href: '/projects' }, { label: project.name, href: basePath }],
    name: project.name,
    talkLabel: projectTalkLabel(project),
    factsHeading: 'About this project',
    description: project.description,
    backHref: '/projects',
    projectId: project.id,
    sessionLocation: { primaryOwnerType: 'project', primaryOwnerId: project.id },
    agents,
    defaultAgentId: project.defaultAgentId,
    composerPlaceholder: 'Talk about this project…',
    noAgentsNotice: 'Add an agent to this project to talk to it',
    facts: projectFacts(project, defaultAgent, projectSpace?.kind === 'PERSON' ? 'Your space' : projectSpace?.name),
    notice: project.closedAt ? <ClosedBanner project={project} closedAt={project.closedAt} isMember={isMember} />
      : project.executionSite?.filesAway ? <FilesAwayNotice name={project.name} away={project.executionSite.filesAway} />
        : waits ? <WaitNotice words={waits} /> : undefined,
    waits: unreachedWords(project),
    noConversations: !withWork,
    teamRows: personal || !withWork ? undefined : teamRows(project.id, panelRows as PanelRows | undefined),
    linkedTools: personal ? chatLinkedTools(project.id) : withWork ? memberAliases(project.id) : undefined,
    toolGroups: projectTools(project, {
      isProjectAdmin,
      space,
      runs: runs as unknown[] | undefined,
      filesCounts,
      computers,
      workflows,
      skills,
      secrets,
      github,
    }),
    overview: <ProjectOverview project={project} kind={kind} isProjectAdmin={isProjectAdmin} facts={kind === 'space' ? undefined : overviewFacts(projectSpace, project)} />,
    sectionOrder: sectionOrderOf(kind),
    ...(kind === 'space' ? spacePlaceFields(agents, site) : {}),
  }
  return { project, place, read }
}
