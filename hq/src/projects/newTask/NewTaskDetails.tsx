import type { ReactNode } from 'react'
import type { CustomFieldView, TaskTypeView } from '@agenthix/core'
import { useQuery, getTask } from 'wasp/client/operations'
import { Nudge } from '@agenthix/ui/attention'
import { NativeSelect, DateField } from '@agenthix/ui/primitives'
import { AgentPicker, TaskFact } from '@agenthix/ui/tasks'
import { columnChoices, startsIn } from '../components/taskPlace'
import { MilestonePicker } from '../planning/components/pickers/MilestonePicker'
import { TaskPicker } from '../planning/components/pickers/TaskPicker'
import { OPERATIONAL_WORK } from '../planning/roadmapWords'
import { willSee } from '../planning/components/pickers/usePicking'
import { retryUnlessDenied } from '../place/retryUnlessDenied'
import { sameSide } from './privateTasks'
import { showsModel, type NewTaskValues } from './newTaskState'
import { NewTaskProducts } from '../../products/components/NewTaskProducts'

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3 border-t border-border-subtle pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-small font-medium text-text-primary">{title}</h3>
      {children}
    </section>
  )
}

/** Its own milestone, or that it is operational, or, with neither, what it takes from the parent chosen, with whose it is. */
function MilestoneOfNewTask({ parent, milestone, operational, project, onChange }: Pick<NewTaskValues, 'parent' | 'milestone' | 'operational'> & { project: NewTaskProject; onChange: (patch: Partial<NewTaskValues>) => void }) {
  const { data } = useQuery(getTask, parent ? { taskId: parent.id } : undefined, { enabled: !!parent, retry: retryUnlessDenied })
  const held = data?.milestone?.name ?? (data?.operational ? OPERATIONAL_WORK : null)
  const above = parent && held ? `${held}, from ${parent.key}` : null
  return (
    <TaskFact label="Milestone">
      <MilestonePicker
        none={above ?? 'None'} project={project} value={milestone?.name ?? (operational ? OPERATIONAL_WORK : null)}
        onPick={m => onChange({ milestone: { id: m.id, name: m.name, projectId: m.project.id }, operational: false })} clear={milestone || operational ? { words: above ?? 'None', onClear: () => onChange({ milestone: null, operational: false }) } : undefined}
        onOperational={operational ? undefined : () => onChange({ milestone: null, operational: true })}
      />
      {milestone && milestone.projectId !== project.id && <p className="mt-1 text-micro text-text-muted">{willSee(project.name)}</p>}
    </TaskFact>
  )
}

export interface NewTaskProject { id: string; key: string; name: string; /** The person's alone: Your space, or a personal project. */ own?: boolean }

export interface NewTaskDetailsProps {
  values: NewTaskValues
  onChange: (patch: Partial<NewTaskValues>) => void
  types: TaskTypeView[]
  agents: { id: string; name: string }[]
  /** The project it is for, the others it may be for, and choosing one; left out where there is none to choose. */
  project: NewTaskProject
  projects: NewTaskProject[]
  onProject: (id: string) => void
  /** Its parent or its milestone was settled where the form was opened: neither is asked. */
  settled?: 'parent' | 'milestone'
  /** Whether the person sees the project's work: its agent, model, start time and workspace are offered only then. */
  seesWork?: boolean
  /** The sprints a task can be planned into: the current one and those planned ahead. */
  sprints: { id: string; name: string }[]
  /** The project's custom fields: the Fields group, as the task page's Details draws it. */
  fields: CustomFieldView[]
  /** The model picker for the chosen agent: the host's, which reads what the project allows. */
  renderModel: (state: { agentId: string; value: string; onChange: (v: string) => void }) => ReactNode
  /** Who may own it: those who can work in the project, whoever makes it first, as "You" until the people are read. One alone is only said. */
  owners: { userId: string; name: string }[]
  /** The others could not be read: said beside the owner, where it moves nothing, with Try again. */
  onOwnersAgain?: () => void
  /** The workspace its runs work in: the host's field, which reads the project's workspaces. */
  renderWorkspace: () => ReactNode
}

/**
 * The task page's Details for a task not yet made (TK1): Who, Plan, When, Fields, About. Its type is Task until
 * another is chosen. Its status is any of its type's, Backlog until another is chosen or the column it was added from;
 * it goes at the bottom of the project's order. A sprint chosen moves a Backlog task to To do once it is made (N1). Someone who doesn't see the project's work is
 * offered its plan alone (tasks.md T11).
 */
export function NewTaskDetails({ values: v, onChange, types, agents, project, projects, onProject, settled, seesWork = true, sprints, fields, renderModel, owners, onOwnersAgain, renderWorkspace }: NewTaskDetailsProps) {
  // What is chosen is on this project's side, so only those on it may take its place.
  const here = projects.find(p => p.id === project.id) ?? project
  const places = projects.filter(p => (!v.milestone && !v.parent) || sameSide(p, here))
  const open = types.filter(t => !t.archivedAt)
  const type = types.find(t => t.id === v.typeId)
  const statuses = columnChoices(type, null)
  return (
    <div className="space-y-4">
      {(seesWork || owners.length > 0) && (
        <Group title="Who">
          {owners[0] && (
            <TaskFact label="Owner">
              {seesWork && owners.length > 1 ? (
                <NativeSelect size="sm" aria-label="Owner" value={v.ownerId || owners[0].userId} onChange={e => onChange({ ownerId: e.target.value === owners[0]!.userId ? '' : e.target.value })}>
                  {owners.map((o, i) => <option key={o.userId} value={o.userId}>{o.name}{i === 0 && ' (you)'}</option>)}
                </NativeSelect>
              ) : (
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="truncate">{owners[0].name === 'You' ? 'You' : `${owners[0].name} (you)`}</span>
                  {seesWork && onOwnersAgain && <span className="shrink-0"><Nudge place="row" action={{ label: 'Try again', onClick: onOwnersAgain }}>Others not read</Nudge></span>}
                </span>
              )}
            </TaskFact>
          )}
          {seesWork && <TaskFact label="Agent">
            <AgentPicker currentAgentId={v.agentId || null} agents={agents} onAssign={id => onChange({ agentId: id ?? '' })} />
          </TaskFact>}
          {seesWork && showsModel(v) && renderModel({ agentId: v.agentId, value: v.modelChoice, onChange: modelChoice => onChange({ modelChoice }) })}
        </Group>
      )}

      <Group title="Plan">
        <TaskFact label="Project">
          <NativeSelect size="sm" aria-label="Project" value={project.id} onChange={e => onProject(e.target.value)}>
            {!places.some(p => p.id === project.id) && <option value={project.id}>{project.name}</option>}
            {places.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </NativeSelect>
        </TaskFact>
        <TaskFact label="Type">
          <NativeSelect size="sm" aria-label="Type" value={v.typeId} disabled={open.length === 0} onChange={e => onChange({ typeId: e.target.value })}>
            {open.length === 0 && <option value="">…</option>}
            {open.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </NativeSelect>
        </TaskFact>
        <TaskFact label="Status">
          <NativeSelect size="sm" aria-label="Status" value={startsIn(type, v.columnId || null)?.id ?? ''} disabled={statuses.length === 0} onChange={e => onChange({ columnId: e.target.value })}>
            {statuses.length === 0 && <option value="">…</option>}
            {statuses.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
          </NativeSelect>
        </TaskFact>
        <NewTaskProducts projectId={project.id} projectName={project.name} value={v.productIds} onChange={productIds => onChange({ productIds })} />
        <TaskFact label="Sprint">
          <NativeSelect size="sm" aria-label="Sprint" value={v.sprintId} onChange={e => onChange({ sprintId: e.target.value })}>
            <option value="">None</option>
            {sprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </NativeSelect>
        </TaskFact>
        {!settled && (
          <>
            <TaskFact label="Parent">
              <TaskPicker
                label="Parent" as="parent" none="None" project={project} value={v.parent ? `${v.parent.key} ${v.parent.title}` : null} without={v.parent ? [v.parent.id] : []}
                onPick={t => onChange({ parent: { id: t.id, key: t.key, title: t.title, projectId: t.project.id } })} clear={v.parent ? { words: 'None', onClear: () => onChange({ parent: null }) } : undefined}
              />
              {v.parent && v.parent.projectId !== project.id && <p className="mt-1 text-micro text-text-muted">{willSee(project.name)}</p>}
            </TaskFact>
            <MilestoneOfNewTask parent={v.parent} milestone={v.milestone} operational={v.operational} project={project} onChange={onChange} />
          </>
        )}
      </Group>

      <Group title="When">
        <TaskFact label="Due">
          <DateField aria-label="Due" emptyText="None" value={v.due} onChange={e => onChange({ due: e.target.value })} />
        </TaskFact>
        {seesWork && (
          <TaskFact label="Starts">
            <DateField aria-label="Starts" withTime emptyText="Not scheduled" value={v.startsAt} onChange={e => onChange({ startsAt: e.target.value })} />
          </TaskFact>
        )}
      </Group>

      {fields.length > 0 && (
        <Group title="Fields">
          {fields.map(f => (
            <TaskFact key={f.id} label={f.name}>
              <NativeSelect
                size="sm" aria-label={f.name} value={v.fields[f.id] ?? ''}
                onChange={e => onChange({ fields: { ...v.fields, [f.id]: e.target.value } })}
              >
                <option value="">—</option>
                {f.options.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
              </NativeSelect>
            </TaskFact>
          ))}
        </Group>
      )}

      <Group title="About">
        <TaskFact label="Priority">
          <NativeSelect size="sm" aria-label="Priority" value={v.priority} onChange={e => onChange({ priority: e.target.value })}>
            {(['HIGH', 'MEDIUM', 'LOW'] as const).map(p => <option key={p} value={p}>{p.charAt(0) + p.slice(1).toLowerCase()}</option>)}
          </NativeSelect>
        </TaskFact>
        {seesWork && renderWorkspace()}
      </Group>
    </div>
  )
}
