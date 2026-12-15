import { useMemo } from 'react'
import { useNavigate } from 'react-router'
import { useQuery, getProjectPreview, getTasks } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { ProjectOverviewView, type ProjectPreviewData } from '@agenthix/ui/people'
import { personAvatarOf } from '../../people/AuthedPersonAvatar'
import { PersonProfileTrigger } from '../../people/PersonProfileCard'
import { AgentProfileTrigger } from '../../agents/profile/AgentProfileCard'
import { avatarOf } from '../agents/avatarOf'
import { useMayWork } from '../../shared/hooks/useMayWork'
import { toToolTask, type TaskRowData } from '../pages/toolTaskRows'
import { useNow } from '../pages/useNow'
import { overviewWork } from './overviewWork'
import { isEpicTask } from '../components/taskKind'
import { ProjectWork } from './ProjectWork'
import { PersonalProjectsFact } from './PersonalProjectsFact'
import type { ProjectPlaceKind } from './placeKind'
import { SPACE_PATH } from '../../chat/chatPlacePaths'
import { PinButton } from '../../pins/components/PinButton'

const REFRESH_MS = 15_000

/**
 * A project's Overview for whoever sees its tasks (P4): its work, then who leads it, who is in it and which agents work there.
 * Each card that has nothing links to the tool that adds it; the tool tiles of the left menu are not repeated. Your
 * space and a personal project have no lead and no people, only their person; Your space lists the person's personal
 * projects too.
 */
export function ProjectOverview({ project, kind = 'shared', isProjectAdmin, leadingFacts }: {
  project: { id: string; key: string; name: string; seesWork?: boolean }
  kind?: ProjectPlaceKind
  isProjectAdmin: boolean
  /** Its space and dates, first in the facts line (spaces screens N20). */
  leadingFacts?: string[]
}) {
  const navigate = useNavigate()
  const now = useNow()
  const mayWork = useMayWork(project.id)
  const live = { refetchInterval: REFRESH_MS }
  const query = useQuery(getProjectPreview, { projectId: project.id }, live)
  const { data } = query
  const read = useBackgroundRead(query, { what: 'The project', pollMs: REFRESH_MS })
  const { data: rows } = useQuery(getTasks, { projectId: project.id }, live)
  const work = useMemo(
    () => overviewWork((rows ?? []).filter(r => !isEpicTask(r as unknown as { type?: { kind: string } | null })).map(r => toToolTask(r as unknown as TaskRowData, project)), now),
    [rows, project, now],
  )
  if (!data) return read.failedWithoutData ? read.nudge : <p className="px-4 py-6 text-small text-text-muted">Loading…</p>

  const home = kind === 'space' ? SPACE_PATH : `/projects/${project.key}`
  const go = (tool: string) => () => navigate(`${home}?tool=${tool}`)
  // Whoever sees its tasks is shown them here, in it or not: the counts in their place are for nobody who got this far.
  const preview = { ...(data as unknown as ProjectPreviewData), isMember: true }
  const personal = kind !== 'shared'
  return (
    <ProjectOverviewView
      preview={kind === 'space' ? { ...preview, project: { ...preview.project, name: 'Your space' } } : preview}
      // The project's pin, right of its title, for anyone who sees it; Your space is always there and has none.
      titlePin={kind === 'space' ? undefined : <PinButton kind="PROJECT" itemId={project.id} says={{ pin: `Pin ${project.name}`, unpin: `Unpin ${project.name}` }} />}
      personal={personal}
      leadingFacts={leadingFacts}
      personalProjects={kind === 'space' ? <PersonalProjectsFact /> : undefined}
      now={now}
      renderPersonAvatar={personAvatarOf}
      renderAgentAvatar={avatarOf}
      profileOf={(userId, children) => <PersonProfileTrigger userId={userId}>{children}</PersonProfileTrigger>}
      agentProfileOf={(agentId, children) => <AgentProfileTrigger agentId={agentId}>{children}</AgentProfileTrigger>}
      joining={false}
      onJoin={() => {}}
      work={<ProjectWork work={work} base={home} />}
      actions={personal ? {
        newTask: mayWork ? go('tasks') : undefined,
        openAgents: go('agents'),
        ...(isProjectAdmin ? { assignAgent: go('agents'), addDescription: go('settings') } : {}),
      } : {
        newTask: mayWork ? go('tasks') : undefined,
        openMembers: project.seesWork === false ? undefined : go('members'),
        ...(isProjectAdmin ? { chooseLead: go('settings'), addPeople: go('members'), assignAgent: go('members'), addDescription: go('settings') } : {}),
      }}
    />
  )
}
