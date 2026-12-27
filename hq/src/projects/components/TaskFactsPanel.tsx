import type { ReactNode } from 'react'
import { AgentPicker, TaskFact, connectedAgentName } from '@agenthix/ui/tasks'
import { DateField, NativeSelect, FOCUS_RING } from '@agenthix/ui/primitives'
import { useAction, clearTaskSchedule, updateTaskPlan } from 'wasp/client/operations'
import type { TaskMilestonePointer, TaskPointer } from '@agenthix/core'
import type { TaskRights } from '../../shared/hooks/useTaskRights'
import { TaskModelField } from '../../models-settings/components/TaskModelField'
import { PersonProfileTrigger } from '../../people/PersonProfileCard'
import { BlockedByFact, MilestoneFact, ParentFact } from '../planning/components/task/PlanFacts'
import { RiskPill } from '../planning/components/marks'
import { planDay } from '../planning/components/planDay'
import type { TaskSubtasks } from '../planning/subtasks'
import type { TaskCreator } from '../taskCreator'
import { TaskWaitsForMark } from '../../questions/components/TaskQuestions'
import { WorkedOnByFact } from '../holder/components/WorkedOnByFact'
import { useAskFirst } from '../holder/components/useAskFirst'
import { heldAs } from '../holder/holder'
import { TaskOnBehalfOfSection } from './TaskOnBehalfOfSection'
import { TaskProductsFact } from '../../products/components/TaskProductsFact'
import { TaskCodeWorkspaceFact } from './TaskWorkspaceField'
import { TaskSprintFact } from './TaskSprintFact'
import { TaskFieldFacts, useTaskFields } from './TaskFieldFacts'
import { startsText } from './TaskRunAt'
import type { TaskPlace } from './TaskPlacement'
import type { useTaskDetail } from '../hooks/useTaskDetail'

type Detail = ReturnType<typeof useTaskDetail>

/** Runs a change; a failure opens the centred dialog, with Try again. */
export type TaskChange = (what: string, work: () => Promise<unknown>) => void

/** A group whose every fact is left out, as each one with nothing in it is for who may not change it, isn't shown (tasks.md T5a). */
function Group({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section aria-label={name} className="space-y-3 border-t border-border-subtle pt-4 first:border-t-0 first:pt-0 [&:not(:has(>:not(h3)))]:hidden">
      <h3 className="text-small font-medium text-text-primary">{name}</h3>
      {children}
    </section>
  )
}

const priorityWord = (p: string) => p.charAt(0) + p.slice(1).toLowerCase()
const dayValue = (v: string | Date | null | undefined) => (v ? new Date(v).toISOString().slice(0, 10) : '')

/** When it is due, and, under it, that it is at risk and why (tasks.md T3). */
export function DueFact({ task, why, change, atRisk }: { task: { id: string; planFinish?: string | Date | null }; why?: string; change: TaskChange; atRisk: string | null }) {
  const plan = useAction(updateTaskPlan)
  if (why && !task.planFinish) return null
  return (
    <TaskFact label="Due">
      {why && task.planFinish ? planDay(task.planFinish) : (
        <DateField
          aria-label="Due" emptyText="None" value={dayValue(task.planFinish)}
          onChange={e => { const planFinish = e.target.value || null; change('The due date', () => plan({ taskId: task.id, planFinish })) }}
        />
      )}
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
 * A task's Details (tasks.md T3), the same for every type, in groups: Who (its owner, its agent and that one's model, and who worked on it), Plan (type,
 * status, sprint, parent, milestone, products, what blocks it; the rank is never a field: D14), When (due, and when Run at… starts
 * it), Fields (the project's custom fields, when it has any: D4) and About (priority, workspace, who created it).
 * What the person may not change is plain text, and left out when it has nothing in it; the line above says why, once
 * (tasks.md T5a).
 */
export function TaskFactsPanel({ detail, place, change, rights, seesWork = true, project, plan, createdBy, onRunAt }: {
  detail: Detail
  place: TaskPlace
  change: TaskChange
  rights: TaskRights
  /** Whether they read its project's work: the model, the start time and the workspace are only for who does. */
  seesWork?: boolean
  project: { id: string; name: string; key?: string }
  /** Its subtasks' read, which says whether it is at risk and whose milestone it takes; absent while it is read. */
  plan?: TaskSubtasks
  createdBy?: TaskCreator | null
  /** Opens Run at…. */
  onRunAt: () => void
}) {
  const clearStart = useAction(clearTaskSchedule)
  const task = detail.task
  const fields = useTaskFields(task)
  const { askFirst, dialog } = useAskFirst()
  if (!task) return null
  const refetch = () => void detail.refetchTask()
  const { parent = null, milestone = null, modelChoice } = task as { parent?: TaskPointer | null; milestone?: TaskMilestonePointer | null; modelChoice?: string | null }
  const why = rights.whyNotPlan, whyWork = rights.whyNotWork
  const planned = { id: task.id, project }
  const connected = task.connectedAgent ?? null
  const agentName = task.assignedAgent?.name ?? detail.agents.find(a => a.id === task.assignedAgentId)?.name ?? (connected && connectedAgentName(connected))
  return (
    <>
      <Group name="Who">
        <TaskOnBehalfOfSection taskId={task.id} onChanged={refetch} />
        {!rights.whyNotAgent ? (
          <TaskFact label="Agent">
            <AgentPicker
              currentAgentId={task.assignedAgentId ?? null} connected={connected} agents={detail.agents}
              onAssign={id => askFirst([task], detail.agents.find(a => a.id === id)?.name ?? null, () =>
                change('The agent', () => detail.patch({ assignedAgentId: id || null, agentSeen: heldAs({ agentId: task.assignedAgentId, connected }) })))}
            />
            {dialog}
          </TaskFact>
        ) : agentName && <TaskFact label="Agent">{agentName}</TaskFact>}
        {/* The task's model shows once its read carries the choice. */}
        {seesWork && modelChoice !== undefined && !!task.assignedAgentId && (whyWork
          // `<provider>/<model>`: the model's own name is said; the agent's default, nothing chosen, isn't.
          ? modelChoice && <TaskFact label="Model">{modelChoice.slice(modelChoice.indexOf('/') + 1)}</TaskFact>
          : <TaskModelField
              projectId={task.projectId} agentId={task.assignedAgentId} value={modelChoice ?? ''}
              onChange={v => change('The model', () => detail.patch({ modelChoice: v || null }))}
            />
        )}
        {seesWork && <WorkedOnByFact taskId={task.id} />}
      </Group>
      <Group name="Plan">
        {why ? place.type && <TaskFact label="Type">{place.type.name}</TaskFact> : <TaskFact label="Type">
          <NativeSelect
            size="sm" aria-label="Type" value={place.type?.id ?? ''} disabled={!place.type}
            onChange={e => change('The type', () => place.setType(e.target.value))}
          >
            {!place.type && <option value="">…</option>}
            {place.typeChoices.map(c => <option key={c.id} value={c.id} disabled={!!c.disabledWhy} title={c.disabledWhy}>{c.hint ? `${c.label} (${c.hint})` : c.label}</option>)}
          </NativeSelect>
        </TaskFact>}
        {why ? place.column && <TaskFact label="Status">{place.column.name}</TaskFact> : <TaskFact label="Status">
          <NativeSelect
            size="sm" aria-label="Status" value={place.column?.id ?? ''} disabled={!place.column}
            onChange={e => change('The status', () => place.setColumn(e.target.value))}
          >
            {!place.column && <option value="">…</option>}
            {place.columnChoices.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </NativeSelect>
        </TaskFact>}
        <TaskWaitsForMark taskId={task.id} className="-mt-1.5 block" />
        <TaskSprintFact task={task} whyNot={why} change={change} onChanged={refetch} />
        <ParentFact task={planned} why={why} change={change} parent={parent} />
        <MilestoneFact task={planned} why={why} change={change} milestone={milestone} operational={plan?.operational ?? !!task.operational} from={plan?.milestoneFrom ?? null} />
        <TaskProductsFact task={task} project={project} why={why} admin={rights.admin} change={change} onChanged={refetch} />
        <BlockedByFact task={planned} why={why} change={change} />
      </Group>
      <Group name="When">
        <DueFact task={task} why={why} change={change} atRisk={plan?.atRisk ?? null} />
        {seesWork && (task.scheduleAt || !whyWork) && (
          <TaskFact label="Starts">
            <span className={task.scheduleAt ? '' : 'text-text-muted'}>{startsText(task.scheduleAt)}</span>
            {/* A connected agent starts where its person runs it: its task takes no time, and one it had may be taken off. */}
            {!whyWork && (!connected || task.scheduleAt) && (
              <>
                {' · '}
                <button
                  type="button" className={`rounded text-link hover:underline ${FOCUS_RING}`}
                  onClick={connected ? () => change('The start time', () => clearStart({ taskId: task.id })) : onRunAt}
                >
                  {connected ? 'Clear' : task.scheduleAt ? 'Change…' : 'Run at…'}
                </button>
              </>
            )}
            {!whyWork && connected && <p className="mt-1 text-micro text-text-muted">A connected agent isn’t started from here.</p>}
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
          {why ? priorityWord(task.priority) : (
            <NativeSelect size="sm" aria-label="Priority" value={task.priority} onChange={e => change('The priority', () => detail.patch({ priority: e.target.value }))}>
              {(['HIGH', 'MEDIUM', 'LOW'] as const).map(p => <option key={p} value={p}>{priorityWord(p)}</option>)}
            </NativeSelect>
          )}
        </TaskFact>
        {seesWork && (
          <TaskCodeWorkspaceFact
            projectId={task.projectId} taskId={task.id} disabled={!!whyWork}
            onChange={id => change('The workspace', () => detail.patch({ workspaceId: id }))}
          />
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
