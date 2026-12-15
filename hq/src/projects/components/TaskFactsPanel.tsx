import type { ReactNode } from 'react'
import { AgentPicker, TaskFact } from '@agenthix/ui/tasks'
import { NativeSelect, FOCUS_RING } from '@agenthix/ui/primitives'
import { VIEWER_CANNOT_WORK } from '../../shared/hooks/useMayWork'
import { TaskModelField } from '../../models-settings/components/TaskModelField'
import { TaskPlanFacts } from './TaskPlanFacts'
import { TaskOnBehalfOfSection } from './TaskOnBehalfOfSection'
import { TaskWorkspaceHint, TaskWorkspaceSelect } from './TaskWorkspaceField'
import { TaskSprintFact } from './TaskSprintFact'
import { TaskFieldFacts, useTaskFields } from './TaskFieldFacts'
import { startsText } from './TaskRunAt'
import type { TaskPlace } from './TaskPlacement'
import type { useTaskDetail } from '../hooks/useTaskDetail'
import { isEpicTask } from './taskKind'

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

/**
 * A task's Details (TK1), in groups: Who (its agent, the model under it), Plan (type, status, sprint, epic; the
 * rank is never a field: D14), When (due, and when Run at… starts it), Fields (the project's custom fields, when it
 * has any: D4) and About (priority, for, workspace; the attachments are under the description, the working files in the Files tab). An
 * epic is never run, so its agent manages it and it has no model, start time, epic or workspace; it
 * keeps its milestone.
 */
export function TaskFactsPanel({ detail, place, change, canChange, seesWork = true, onRunAt }: {
  detail: Detail
  place: TaskPlace
  change: TaskChange
  canChange: boolean
  /** Whether they read its project's work: the model, the start time and the workspace are only for who does. */
  seesWork?: boolean
  /** Opens Run at…; absent on an epic. */
  onRunAt?: () => void
}) {
  const task = detail.task
  const fields = useTaskFields(task)
  if (!task) return null
  const isEpic = isEpicTask(task)
  const refetch = () => void detail.refetchTask()
  const modelChoice = (task as { modelChoice?: string | null }).modelChoice
  // A refusal known in advance: the field greyed, with why as its tooltip.
  const why = canChange ? undefined : VIEWER_CANNOT_WORK
  return (
    <>
      <Group name="Who">
        <TaskFact label="Agent">
          <AgentPicker currentAgentId={task.assignedAgentId ?? null} agents={detail.agents} disabled={!canChange} disabledReason={why} onAssign={id => change('The agent', () => detail.patch({ assignedAgentId: id || null }))} />
        </TaskFact>
        {/* The task's model shows once its read carries the choice. */}
        {seesWork && !isEpic && modelChoice !== undefined && (
          <div title={why}><TaskModelField
            projectId={task.projectId} agentId={task.assignedAgentId} value={modelChoice ?? ''} disabled={!canChange}
            onChange={v => change('The model', () => detail.patch({ modelChoice: v || null }))}
          /></div>
        )}
      </Group>
      <Group name="Plan">
        <TaskFact label="Type">
          <NativeSelect
            size="sm" aria-label="Type" title={why} value={place.type?.id ?? ''} disabled={!canChange || !place.type}
            onChange={e => change('The type', () => place.setType(e.target.value))}
          >
            {!place.type && <option value="">…</option>}
            {place.typeChoices.map(c => <option key={c.id} value={c.id} disabled={!!c.disabledWhy} title={c.disabledWhy}>{c.label}</option>)}
          </NativeSelect>
        </TaskFact>
        <TaskFact label="Status">
          <NativeSelect
            size="sm" aria-label="Status" title={why} value={place.column?.id ?? ''} disabled={!canChange || !place.column}
            onChange={e => change('The status', () => place.setColumn(e.target.value))}
          >
            {!place.column && <option value="">…</option>}
            {place.columnChoices.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </NativeSelect>
        </TaskFact>
        <TaskSprintFact task={task} canChange={canChange} change={change} onChanged={refetch} />
        {!isEpic && <TaskPlanFacts task={task as never} onChanged={refetch} part="link" />}
      </Group>
      <Group name="When">
        <TaskPlanFacts task={task as never} onChanged={refetch} part="due" />
        {isEpic && <TaskPlanFacts task={task as never} onChanged={refetch} part="link" />}
        {seesWork && !isEpic && (
          <TaskFact label="Starts">
            <span className={task.scheduleAt ? '' : 'text-text-muted'}>{startsText(task.scheduleAt)}</span>
            {onRunAt && canChange && (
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
          <TaskFieldFacts task={task} fields={fields.fields} values={fields.values} canChange={canChange} change={change} onChanged={() => void fields.refetch()} />
        </Group>
      )}
      <Group name="About">
        <TaskFact label="Priority">
          <NativeSelect
            size="sm" aria-label="Priority" title={why} value={task.priority} disabled={!canChange}
            onChange={e => change('The priority', () => detail.patch({ priority: e.target.value }))}
          >
            {(['HIGH', 'MEDIUM', 'LOW'] as const).map(p => <option key={p} value={p}>{p.charAt(0) + p.slice(1).toLowerCase()}</option>)}
          </NativeSelect>
        </TaskFact>
        <TaskOnBehalfOfSection taskId={task.id} onChanged={refetch} />
        {seesWork && !isEpic && (
          <TaskFact label="Workspace">
            <TaskWorkspaceSelect
              projectId={task.projectId} taskId={task.id} disabled={!canChange} title={why}
              onChange={id => change('The workspace', () => detail.patch({ workspaceId: id }))}
            />
            <TaskWorkspaceHint projectId={task.projectId} taskId={task.id} />
          </TaskFact>
        )}
      </Group>
    </>
  )
}
