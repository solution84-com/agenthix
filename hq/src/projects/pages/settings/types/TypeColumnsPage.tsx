import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { useAction, useQuery, getTaskTypeUse, getTaskTypes, updateTaskType } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { useProjectPlace } from '../../../place/useProjectPlace'
import { useMayWork } from '../../../../shared/hooks/useMayWork'
import { useAttention } from '../../../../shared/components/AttentionDialog'
import { refusalText } from '../../../../shared/refusal'
import type { TaskTypeUse } from '../../../taskTypeUse'
import { settingsTabHref } from '../SettingsTabs'
import { SettingsFormFrame } from './SettingsFormFrame'
import { TypeNameField } from './TypeNameField'
import { ColumnLanes } from './ColumnLanes'
import { typeSubline, tasksWords } from './typeRules'
import { PageRoleLine } from '../../../components/RoleLine'
import { ProjectPlaceMissing } from '../../../place/ProjectPlaceMissing'
import { RecordNotFoundPage } from '../../../../notFound/RecordNotFoundPage'
import { placeHeadCrumbs } from '../../../place/placeHeadCrumbs'

/**
 * A task type's statuses, at `/projects/:key/settings/types/:typeId` (spec D10): its name, saved with Save, and
 * its statuses inside the four task states, each change made as it happens. The built-in types can be renamed too; they stay
 * what they are underneath.
 */
export function TypeColumnsPage() {
  const { key = '', typeId = '' } = useParams<{ key: string; typeId: string }>()
  const navigate = useNavigate()
  const { project, place, read: projectRead } = useProjectPlace(key)
  const projectId = project?.id
  const mayChange = useMayWork(projectId)
  const typesQuery = useQuery(getTaskTypes, projectId ? { projectId, includeArchived: true } : undefined, { enabled: !!projectId })
  const { data: types, refetch } = typesQuery
  const read = useBackgroundRead(typesQuery, { what: 'The task types' })
  const { data: uses, refetch: refetchUse } = useQuery(getTaskTypeUse, projectId ? { projectId } : undefined, { enabled: !!projectId })
  const save = useAction(updateTaskType)
  const attention = useAttention()
  const type = types?.find(t => t.id === typeId)
  const use = (uses as TaskTypeUse[] | undefined)?.find(u => u.typeId === typeId)
  const [name, setName] = useState('')
  useEffect(() => { if (type) setName(type.name) }, [type?.id, type?.name])

  const back = () => navigate(settingsTabHref(key, 'types'))
  const changed = !!type && name.trim() !== type.name
  const why = name.trim() === '' ? 'Give the type a name' : !changed ? 'Nothing has changed' : undefined
  const onSave = () => {
    if (!type || why || !mayChange) return
    save({ typeId: type.id, name: name.trim() }).then(back, err => attention.show({ title: `${type.name} was not saved`, text: refusalText(err), retry: onSave }))
  }
  const under = type ? [typeSubline(type, use), tasksWords(use?.tasks ?? 0)].join(' · ') : undefined

  if (!project && projectRead.error) return <ProjectPlaceMissing read={projectRead} />
  if (types && !type) {
    const list = settingsTabHref(key, 'types')
    return <RecordNotFoundPage kind="taskType" trail={[...placeHeadCrumbs(place, project?.name), { label: 'Task types', href: list }]} way={{ label: 'Go to its task types', href: list }} />
  }
  return (
    <SettingsFormFrame
      projectKey={key} place={place} projectName={project?.name} title={type?.name ?? 'Task type'} under={under}
      // Who may not change it reads it, with no Save; the line says why once (tasks.md T5b).
      onCancel={back} submit={mayChange ? { label: 'Save', onClick: onSave, disabled: !!why, why } : null}
    >
      {projectId && <PageRoleLine projectId={projectId} when={!mayChange} framed={false} className="pb-4" />}
      {read.failedWithoutData ? read.nudge : !types || !type ? <p className="text-small text-text-muted">Loading…</p> : (
        <div className="space-y-4">
          {mayChange && <TypeNameField name={name} onName={setName} />}
          <div className="border-t border-border-subtle pt-4">
            <p className="mb-3 text-small text-text-secondary"><span className="max-lg:hidden">Statuses, in the order of its board’s columns</span><span className="lg:hidden">Statuses, in board order</span></p>
            <ColumnLanes type={type} held={use?.columns ?? {}} projectKey={key} mayChange={mayChange} onChanged={() => { void refetch(); void refetchUse() }} />
          </div>
        </div>
      )}
      {attention.dialog}
    </SettingsFormFrame>
  )
}
