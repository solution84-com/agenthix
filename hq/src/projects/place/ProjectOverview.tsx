import { useNavigate } from 'react-router'
import { useQuery, getProjectPreview } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { ProjectOverviewView, type ProjectPreviewData } from '@agenthix/ui/people'
import { personAvatarOf } from '../../people/AuthedPersonAvatar'
import { PersonProfileTrigger } from '../../people/PersonProfileCard'
import { AgentProfileTrigger } from '../../agents/profile/AgentProfileCard'
import { avatarOf } from '../agents/avatarOf'
import { useMayPlan } from '../../shared/hooks/useMayPlan'
import { useMayWork } from '../../shared/hooks/useMayWork'
import { NotAddedLine } from './overview/NotAddedLine'
import { PageRoleLine } from '../components/RoleLine'
import { OverviewBody, useProjectOverview } from './overview/OverviewBody'
import { agentsDoing } from '../work/components/agentsDoing'
import { PersonalProjectsFact } from './PersonalProjectsFact'
import type { ProjectPlaceKind } from './placeKind'
import { SPACE_PATH } from '../../chat/chatPlacePaths'
import { PinButton } from '../../pins/components/PinButton'

const REFRESH_MS = 15_000

/**
 * A project's Overview for whoever sees its tasks (roadmap.md RD13 to RD18): how it is going, then who leads it, who is
 * in it and which agents work there. A card that has nothing links to the section that adds it. Your space and a personal
 * project have no lead and no people, only their person; Your space lists the person's personal projects too.
 */
export function ProjectOverview({ project, kind = 'shared', isProjectAdmin, facts }: {
  project: { id: string; key: string; name: string; seesWork?: boolean; closedAt?: Date | string | null }
  kind?: ProjectPlaceKind
  isProjectAdmin: boolean
  /** Its space and dates, one line under the description (spaces screens N20). */
  facts?: string[]
}) {
  const navigate = useNavigate()
  const seesWork = project.seesWork !== false
  const mayWork = useMayWork(project.id) && seesWork
  const mayPlan = useMayPlan(project.id)
  const query = useQuery(getProjectPreview, { projectId: project.id }, { refetchInterval: REFRESH_MS })
  const read = useBackgroundRead(query, { what: 'The project', pollMs: REFRESH_MS })
  const going = useProjectOverview(project.id)
  if (!query.data) return read.failedWithoutData ? read.nudge : <p className="px-4 py-6 text-small text-text-muted">Loading…</p>

  const home = kind === 'space' ? SPACE_PATH : `/projects/${project.key}`
  const go = (tool: string) => () => navigate(`${home}?tool=${tool}`)
  const preview = query.data as unknown as ProjectPreviewData
  const personal = kind !== 'shared'
  return (
    <>
    {kind === 'shared' && <NotAddedLine project={project} />}
    {/* What the Overview leaves out for them, Assign agent among it, said once (tasks.md T5b). */}
    {kind === 'shared' && <PageRoleLine projectId={project.id} when={!mayWork} addedOnly className="border-b border-border-subtle px-4 py-2 lg:px-6" />}
    <ProjectOverviewView
      preview={kind === 'space' ? { ...preview, project: { ...preview.project, name: 'Your space' } } : preview}
      // The project's pin, right of its title, for anyone who sees it; Your space is always there and has none.
      titlePin={kind === 'space' ? undefined : <PinButton kind="PROJECT" itemId={project.id} says={{ pin: `Pin ${project.name}`, unpin: `Unpin ${project.name}` }} />}
      personal={personal}
      facts={facts}
      personalProjects={kind === 'space' ? <PersonalProjectsFact /> : undefined}
      renderPersonAvatar={personAvatarOf}
      renderAgentAvatar={avatarOf}
      profileOf={(userId, children) => <PersonProfileTrigger userId={userId}>{children}</PersonProfileTrigger>}
      agentProfileOf={(agentId, children) => <AgentProfileTrigger agentId={agentId}>{children}</AgentProfileTrigger>}
      agentDoing={going.data && seesWork ? agentsDoing(going.data.work.now.rows) : undefined}
      body={<OverviewBody project={project} home={home} agents={preview.agents} mayAct={mayWork} mayPlan={mayPlan} seesWork={seesWork} onNewTask={mayPlan ? go('tasks') : undefined} />}
      actions={personal ? {
        openAgents: go('agents'),
        ...(isProjectAdmin ? { assignAgent: go('agents'), addDescription: go('settings') } : {}),
      } : {
        openMembers: seesWork ? go('members') : undefined,
        ...(isProjectAdmin ? { chooseLead: go('settings'), addPeople: go('members'), assignAgent: go('members'), addDescription: go('settings') } : {}),
      }}
    />
    </>
  )
}
