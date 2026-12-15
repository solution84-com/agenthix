import type { ReactNode } from 'react'
import { AgentPicker, TaskFact } from '@agenthix/ui/tasks'
import { DateField, NativeSelect, FOCUS_RING } from '@agenthix/ui/primitives'
import { useAction, updateTaskPlan } from 'wasp/client/operations'
import type { TaskMilestonePointer, TaskPointer } from '@agenthix/core'
import type { TaskRights } from '../../shared/hooks/useTaskRights'
import { TaskModelField } from '../../models-settings/components/TaskModelField'
import { PersonProfileTrigger } from '../../people/PersonProfileCard'
import { BlockedByFact, MilestoneFact, ParentFact } from '../planning/components/task/PlanFacts'
import { RiskPill } from '../planning/components/marks'
import type { TaskSubtasks } from '../planning/subtasks'
import type { TaskCreator } from '../taskCreator'
import { TaskOnBehalfOfSection } from './TaskOnBehalfOfSection'
import { TaskWorkspaceHint, TaskWorkspaceSelect } from './TaskWorkspaceField'
import { TaskSprintFact } from './TaskSprintFact'
import { TaskFieldFacts, useTaskFields } from './TaskFieldFacts'
import { startsText } from './TaskRunAt'
import type { TaskPlace } from './TaskPlacement'
import type { useTaskDetail } from '../hooks/useTaskDetail'

type Detail = ReturnType<typeof useTaskDetail>

/** Runs a change; a failure opens the centred dialog, with Try again. */
export type TaskChange = (what: string, work: () => Promise<unknown>) => void

function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section aria-label={name} className="space-y-3 border-t border-border-subtle pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-small font-medium text-text-primary">{name}</h3>
      {children}
    </section>
  )
}

const dayValue = (v: string | Date | null | undefined) => (v ? new Date(v).toISOString().slice(0, 10) : '')

/** When it is due, and, under it, that it is at risk and why (tasks.md T3). */
export function DueFact({ task, why, change, atRisk }: { task: { id: string; planFinish?: string | Date | null }; why?: string; change: TaskChange; atRisk: string | null }) {
  const plan = useAction(updateTaskPlan)
  return (
    <TaskFact label="Due">
      <DateField
        aria-label="Due" emptyText="None" disabled={!!why} title={why} value={dayValue(task.planFinish)}
        onChange={e => { const planFinish = e.target.value || null; change('The due date', () => plan({ taskId: task.id, planFinish })) }}
      />
      {atRisk && (
        <div className="mt-1.5 space-y-1">
          <RiskPill why={atRisk} />
          <p className="text-micro text-text-secondary">{atRisk}</p>
        </div>
      )}
    </TaskFact>
  )
}

/**
 * A task's Details (tasks.md T3), the same for every type, in groups: Who (its agent, the model under it), Plan (type,
 * status, sprint, parent, milestone, what blocks it; the rank is never a field: D14), When (due, and when Run at… starts
 * it), Fields (the project's custom fields, when it has any: D4) and About (priority, for, workspace, who created it).
 * What the person may not change is greyed, with why as its tooltip.
 */
export function TaskFactsPanel({ detail, place, change, rights, seesWork = true, project, plan, createdBy, onRunAt }: {
  detail: Detail
  place: TaskPlace
  change: TaskChange
  rights: TaskRights
  /** Whether they read its project's work: the model, the start time and the workspace are only for who does. */
  seesWork?: boolean
  project: { id: string; name: string }
  /** Its subtasks' read, which says whether it is at risk and whose milestone it takes; absent while it is read. */
  plan?: TaskSubtasks
  createdBy?: TaskCreator | null
  /** Opens Run at…. */
  onRunAt: () => void
}) {
  const task = detail.task
  const fields = useTaskFields(task)
  if (!task) return null
  const refetch = () => void detail.refetchTask()
  const { parent = null, milestone = null, modelChoice } = task as { parent?: TaskPointer | null; milestone?: TaskMilestonePointer | null; modelChoice?: string | null }
  const why = rights.whyNotPlan, whyWork = rights.whyNotWork
  const planned = { id: task.id, project }
  return (
    <>
      <Group name="Who">
        <TaskFact label="Agent">
          <AgentPicker currentAgentId={task.assignedAgentId ?? null} agents={detail.agents} disabled={!!rights.whyNotAgent} disabledReason={rights.whyNotAgent} onAssign={id => change('The agent', () => detail.patch({ assignedAgentId: id || null }))} />
        </TaskFact>
        {/* The task's model shows once its read carries the choice. */}
        {seesWork && modelChoice !== undefined && (
          <div title={whyWork}><TaskModelField
            projectId={task.projectId} agentId={task.assignedAgentId} value={modelChoice ?? ''} disabled={!!whyWork}
            onChange={v => change('The model', () => detail.patch({ modelChoice: v || null }))}
          /></div>
        )}
      </Group>
      <Group name="Plan">
        <TaskFact label="Type">
          <NativeSelect
            size="sm" aria-label="Type" title={why} value={place.type?.id ?? ''} disabled={!!why || !place.type}
            onChange={e => change('The type', () => place.setType(e.target.value))}
          >
            {!place.type && <option value="">…</option>}
            {place.typeChoices.map(c => <option key={c.id} value={c.id} disabled={!!c.disabledWhy} title={c.disabledWhy}>{c.hint ? `${c.label} (${c.hint})` : c.label}</option>)}
          </NativeSelect>
        </TaskFact>
        <TaskFact label="Status">
          <NativeSelect
            size="sm" aria-label="Status" title={why} value={place.column?.id ?? ''} disabled={!!why || !place.column}
            onChange={e => change('The status', () => place.setColumn(e.target.value))}
          >
            {!place.column && <option value="">…</option>}
            {place.columnChoices.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </NativeSelect>
        </TaskFact>
        <TaskSprintFact task={task} whyNot={why} change={change} onChanged={refetch} />
        <ParentFact task={planned} why={why} change={change} parent={parent} />
        <MilestoneFact task={planned} why={why} change={change} milestone={milestone} from={plan?.milestoneFrom ?? null} />
        <BlockedByFact task={planned} why={why} change={change} />
      </Group>
      <Group name="When">
        <DueFact task={task} why={why} change={change} atRisk={plan?.atRisk ?? null} />
        {seesWork && (
          <TaskFact label="Starts">
            <span className={task.scheduleAt ? '' : 'text-text-muted'}>{startsText(task.scheduleAt)}</span>
            {!whyWork && (
              <>
                {' · '}
                <button type="button" onClick={onRunAt} className={`rounded text-link hover:underline ${FOCUS_RING}`}>
                  {task.scheduleAt ? 'Change…' : 'Run at…'}
                </button>
              </>
            )}
          </TaskFact>
        )}
      </Group>
      {fields.fields.length > 0 && (
        <Group name="Fields">
          <TaskFieldFacts task={task} fields={fields.fields} values={fields.values} whyNot={why} change={change} onChanged={() => void fields.refetch()} />
        </Group>
      )}
      <Group name="About">
        <TaskFact label="Priority">
          <NativeSelect
            size="sm" aria-label="Priority" title={why} value={task.priority} disabled={!!why}
            onChange={e => change('The priority', () => detail.patch({ priority: e.target.value }))}
          >
            {(['HIGH', 'MEDIUM', 'LOW'] as const).map(p => <option key={p} value={p}>{p.charAt(0) + p.slice(1).toLowerCase()}</option>)}
          </NativeSelect>
        </TaskFact>
        <TaskOnBehalfOfSection taskId={task.id} whyNot={rights.whyNotPerson} onChanged={refetch} />
        {seesWork && (
          <TaskFact label="Workspace">
            <TaskWorkspaceSelect
              projectId={task.projectId} taskId={task.id} disabled={!!whyWork} title={whyWork}
              onChange={id => change('The workspace', () => detail.patch({ workspaceId: id }))}
            />
            <TaskWorkspaceHint projectId={task.projectId} taskId={task.id} />
          </TaskFact>
        )}
        {createdBy && (
          <TaskFact label="Created by">
            {createdBy.userId ? <PersonProfileTrigger userId={createdBy.userId}>{createdBy.name}</PersonProfileTrigger> : createdBy.name}
          </TaskFact>
        )}
      </Group>
    </>
  )
}
