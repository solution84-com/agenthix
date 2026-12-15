import { FOCUS_RING } from '@agenthix/ui/primitives'
import { useNavigate } from 'react-router'
import { isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { useQuery, useAction, getProjectPerson, getProjectTeams, setProjectMemberRole } from 'wasp/client/operations'
import { ProjectPersonView, isLastAdmin, type ProjectPersonDetailData, type ProjectRoleData } from '@agenthix/ui/people'
import { personAvatarOf } from '../../../people/AuthedPersonAvatar'
import { PersonProfileTrigger } from '../../../people/PersonProfileCard'
import { orgPeoplePath } from '../../../people/orgPeoplePaths'
import { PEOPLE_REFRESH_MS, useProjectPeopleView } from './useProjectPeopleView'
import { TAKE_OVER_LABEL, useTakeOver } from '../../screen/TakeOver'
import { useRoleChange } from '../members/useRoleChange'
import { roleWithOwn } from '../members/memberWords'
import { usePeopleToolUrl } from './usePeopleToolUrl'

export function PersonScreen({ projectId, userId, onBack, onRemove, onLeave, backLabel = 'People' }: {
  projectId: string
  userId: string
  onBack: () => void
  onRemove: () => void
  onLeave: () => void
  backLabel?: string
}) {
  const navigate = useNavigate()
  const { openTool } = usePeopleToolUrl()
  const setRole = useAction(setProjectMemberRole)
  const roles = useRoleChange()
  const takeOver = useTakeOver()
  const query = useQuery(getProjectPerson, { projectId, userId }, { refetchInterval: PEOPLE_REFRESH_MS })
  const { data, isLoading, error, refetch } = query
  const read = useBackgroundRead(query, { what: 'The person', pollMs: PEOPLE_REFRESH_MS })
  const { view } = useProjectPeopleView(projectId)
  const { data: teamsData } = useQuery(getProjectTeams, { projectId })
  const detail = data as ProjectPersonDetailData | undefined
  if (isLoading) return <p className="px-4 py-6 text-small text-text-muted">Loading…</p>
  if (!detail) {
    const gone = !error || isFinal(error)
    return (
      <div className="space-y-2 px-4 py-6 text-small text-text-muted">
        {gone ? <p>That person is not in this project.</p> : read.nudge}
        <button type="button" onClick={onBack} className={`rounded text-link hover:underline ${FOCUS_RING}`}>‹ {backLabel}</button>
      </div>
    )
  }

  const everyone = view?.people ?? []
  const standing = teamsData?.people.find(p => p.userId === userId)
  const teamNames = (standing?.teamIds ?? []).map(id => teamsData?.teams.find(t => t.id === id)?.name).filter((n): n is string => !!n)
  const theirTeams = (teamsData?.teams ?? []).filter(t => standing?.teamIds.includes(t.id)).map(t => ({ id: t.id, name: t.name, role: t.role }))
  const change = (role: ProjectRoleData) => roles.change({
    who: detail.person.name, kind: detail.isMe ? 'you' : 'person', from: detail.role, to: roleWithOwn(role, theirTeams),
    save: () => setRole({ projectId, userId, role }).then(() => void refetch()),
  })
  const name = view?.project.name
  const takeOverLink = detail.viewerIsOrgAdmin && detail.role !== 'ADMIN' && name && (
    <button type="button" className={`rounded text-link hover:underline ${FOCUS_RING}`} onClick={() => takeOver.ask({ id: projectId, name })}>{TAKE_OVER_LABEL}</button>
  )

  return (
    <>
    {read.nudge}
    <ProjectPersonView
      detail={detail}
      now={new Date()}
      lastAdmin={isLastAdmin(everyone, detail)}
      personal={view?.project.personal}
      renderAvatar={personAvatarOf}
      profileOf={(id, children) => <PersonProfileTrigger userId={id} projectId={projectId}>{children}</PersonProfileTrigger>}
      onBack={onBack}
      backLabel={backLabel}
      teams={standing && teamNames.length > 0 ? { names: teamNames, direct: standing.direct, ownRole: standing.ownRole } : undefined}
      onOpenTasks={() => openTool('tasks')}
      onOpenWaiting={taskKey => openTool('tasks', { task: taskKey, at: 'waiting' })}
      onSetRole={change}
      ownRoleNote={<>Another of its admins gives you a higher role. {takeOverLink}</>}
      onManageInOrganisation={() => navigate(orgPeoplePath(userId))}
      onRemove={onRemove}
      onLeave={onLeave}
    />
    {roles.dialogs}
    {takeOver.dialogs}
    </>
  )
}
