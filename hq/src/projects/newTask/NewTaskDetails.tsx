import type { ReactNode } from 'react'
import type { CustomFieldView, TaskTypeView } from '@agenthix/core'
import { NativeSelect, DateField } from '@agenthix/ui/primitives'
import { AgentPicker, TaskFact } from '@agenthix/ui/tasks'
import { columnChoices, startsIn } from '../components/taskPlace'
import { showsModel, type NewTaskValues } from './newTaskState'

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3 border-t border-border-subtle pt-4 first:border-t-0 first:pt-0">
      <h3 className="text-small font-medium text-text-primary">{title}</h3>
      {children}
    </section>
  )
}

export interface NewTaskDetailsProps {
  values: NewTaskValues
  onChange: (patch: Partial<NewTaskValues>) => void
  types: TaskTypeView[]
  agents: { id: string; name: string }[]
  /** The project's tasks it may be put under from this menu. */
  parents: { id: string; number: number; title: string }[]
  /** The sprints a task can be planned into: the current one and those planned ahead. */
  sprints: { id: string; name: string }[]
  /** The project's custom fields: the Fields group, as the task page's Details draws it. */
  fields: CustomFieldView[]
  /** The model picker for the chosen agent: the host's, which reads what the project allows. */
  renderModel: (state: { agentId: string; value: string; onChange: (v: string) => void }) => ReactNode
  /** Who it is for: the person making it. */
  personName: string | null
  /** The workspace its runs work in: the host's field, which reads the project's workspaces. */
  renderWorkspace: () => ReactNode
}

/**
 * The task page's Details for a task not yet made (TK1): Who, Plan, When, Fields, About. Its type is Task until
 * another is chosen. Its status is any of its type's, Backlog until another is chosen or the column it was added from;
 * it goes at the bottom of the project's order. A sprint chosen moves a Backlog task to To do once it is made (N1).
 */
export function NewTaskDetails({ values: v, onChange, types, agents, parents, sprints, fields, renderModel, personName, renderWorkspace }: NewTaskDetailsProps) {
  const open = types.filter(t => !t.archivedAt)
  const type = types.find(t => t.id === v.typeId)
  const statuses = columnChoices(type, null)
  return (
    <div className="space-y-4">
      <Group title="Who">
        <TaskFact label="Agent">
          <AgentPicker currentAgentId={v.agentId || null} agents={agents} onAssign={id => onChange({ agentId: id ?? '' })} />
        </TaskFact>
        {showsModel(v) && renderModel({ agentId: v.agentId, value: v.modelChoice, onChange: modelChoice => onChange({ modelChoice }) })}
      </Group>

      <Group title="Plan">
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
        <TaskFact label="Sprint">
          <NativeSelect size="sm" aria-label="Sprint" value={v.sprintId} onChange={e => onChange({ sprintId: e.target.value })}>
            <option value="">None</option>
            {sprints.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
          </NativeSelect>
        </TaskFact>
        <TaskFact label="Parent">
          <NativeSelect size="sm" aria-label="Parent" value={v.parentId} onChange={e => onChange({ parentId: e.target.value })}>
            <option value="">None</option>
            {parents.map(e => <option key={e.id} value={e.id}>{e.title}</option>)}
          </NativeSelect>
        </TaskFact>
      </Group>

      <Group title="When">
        <TaskFact label="Due">
          <DateField aria-label="Due" emptyText="None" value={v.due} onChange={e => onChange({ due: e.target.value })} />
        </TaskFact>
        <TaskFact label="Starts">
          <DateField aria-label="Starts" withTime emptyText="Not scheduled" value={v.startsAt} onChange={e => onChange({ startsAt: e.target.value })} />
        </TaskFact>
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
        {personName && <TaskFact label="For">{personName} (you)</TaskFact>}
        {renderWorkspace()}
      </Group>
    </div>
  )
}
