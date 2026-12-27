import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { TaskTypeView } from '@agenthix/core'
import { Button, CONTROL_HEIGHT, FOCUS_RING, FIELD } from '@agenthix/ui/primitives'
import { ShowAttention } from '@agenthix/ui/attention'
import { NewTaskDescription } from './NewTaskDescription'
import { startsIn } from '../components/taskPlace'
import { NewTaskDetails, type NewTaskDetailsProps } from './NewTaskDetails'
import {
  canCreate, emptyNewTask, forAnotherProject, freshAfterCreate, onceTypesAreRead, withChange, type NewTaskDefaults, type NewTaskValues,
} from './newTaskState'
import { isFinal, Nudge } from '@agenthix/ui/attention'
import { keepFocus } from '../../shared/keepFocus'
import { pressFailureWords } from '../../shared/failureWords'
import { useKeepWords } from '../../shared/keptWords/KeptWords'
import { PageRoleLine } from '../components/RoleLine'

export const NEW_TASK_FORM_ID = 'new-task-form'

export interface NewTaskFormProps extends Pick<NewTaskDetailsProps, 'agents' | 'project' | 'projects' | 'settled' | 'seesWork' | 'sprints' | 'fields' | 'renderModel' | 'owners' | 'onOwnersAgain'> {
  renderWorkspace: (state: { value: string | null | undefined; onChange: (id: string | null) => void }) => ReactNode
  defaults: NewTaskDefaults
  /** Another project was chosen: its types, agents, sprints and fields are then given. */
  onProject: (id: string) => void
  /** The project's task types; empty while they are read. */
  types: TaskTypeView[]
  /** Makes the task; rejects with the reason, which the dialog shows. A retry after a failure carries on from where it stopped. */
  onCreate: (values: NewTaskValues) => Promise<{ number: number }>
  /** Called with the new task's number when *Create more* is off. */
  onCreated: (created: { number: number }) => void
  onCancel: () => void
  /** Why the person may not make a task here (a project Viewer): every field greyed, and this as Create's tooltip. */
  blockedReason?: string | null
  /** Below `lg` the form's top bar holds Cancel and Create task, so the header bar is left out. */
  topBarOnPhone?: boolean
  /** In a dialog, whose title and buttons stand in for the header bar. */
  inDialog?: boolean
  /** Tells what holds Create elsewhere, a dialog or the phone's top bar, what its button needs to know. */
  onState?: (state: NewTaskFormState) => void
}

/** `why`: why it can't be created now; `written`: something is in it that would be lost. */
export interface NewTaskFormState { busy: boolean; why?: string; written: boolean }

const PRIORITY_WORD: Record<string, string> = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' }
const LABEL = 'mb-1 block text-small font-medium text-text-primary'

/** The folded Details' one line on a phone: "Bug · Reported · Medium". */
function detailsSummary(v: NewTaskValues, types: TaskTypeView[], agents: NewTaskFormProps['agents']): string {
  const type = types.find(t => t.id === v.typeId)
  return [type?.name, agents.find(a => a.id === v.agentId)?.name, startsIn(type, v.columnId || null)?.name, PRIORITY_WORD[v.priority] ?? v.priority].filter(Boolean).join(' · ')
}

/**
 * New task (TK1, D11, N2), on a page shaped like the task's own: a header bar with Cancel and Create task, the page's
 * one filled button, at its right (on a phone, the form's top bar: ✕, the title and Create task); then the title,
 * the description in the one Markdown editor and Create more on the left, and its Details on the right, the type among
 * them, Task until another is chosen. A failure opens a centred dialog and keeps what was typed, and so does losing the right to add one here.
 */
export function NewTaskForm({ defaults, types, agents, project, projects, onProject, settled, seesWork = true, sprints, fields, renderModel, renderWorkspace, owners, onOwnersAgain, onCreate, onCreated, onCancel, blockedReason, topBarOnPhone = false, inDialog = false, onState }: NewTaskFormProps) {
  const [values, setValues] = useState(() => emptyNewTask(defaults, types))
  const [createMore, setCreateMore] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState<{ text: string; final: boolean } | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)
  const title = useRef<HTMLInputElement>(null)

  // A project's types arrive after the page does, and again when another project is chosen.
  useEffect(() => {
    setValues(v => onceTypesAreRead(v, defaults, types))
    // eslint-disable-next-line react-hooks/exhaustive-deps -- what it starts from is taken once
  }, [types])

  const change = (patch: Partial<NewTaskValues>) => setValues(v => withChange(v, patch, types))

  const moveTo = (id: string) => { setValues(v => forAnotherProject(v, types)); onProject(id) }

  const written = values.title.trim() !== '' || values.description.trim() !== '' || values.files.length > 0
  // Someone who may no longer add here keeps what they have written: to copy, or for another project.
  const cutOff = !!blockedReason && written
  // Nothing written and nothing they may add: no form, only the line that says why (tasks.md T5b).
  const locked = !!blockedReason && !cutOff
  const why = (cutOff ? undefined : blockedReason) ?? (canCreate(values) ? undefined : 'Give the task a title first')
  useKeepWords('new-task', settled === 'parent' ? 'The new subtask' : 'The new task', [values.title, values.description].filter(t => t.trim()).join('\n\n'))
  const leftOut = seesWork ? [] : [
    ...(values.ownerId || values.agentId || values.startsAt ? ['Only members choose the owner, the agent and when it starts, so those are left out.'] : []),
    ...(values.files.length > 0 ? [`What you pasted or dropped isn't added: only members add files to ${project.name}.`] : []),
  ]

  const submit = async () => {
    if (busy || why) return
    keepFocus()
    setBusy(true)
    setFailure(null)
    try {
      const created = await onCreate(values)
      if (createMore) {
        setValues(freshAfterCreate(values, defaults, types))
        title.current?.focus()
      } else {
        onCreated(created)
      }
    } catch (e) {
      setFailure({ text: pressFailureWords(e, 'The task wasn’t created. What you typed is kept.'), final: isFinal(e) })
    } finally {
      setBusy(false)
    }
  }

  const tell = useRef(onState)
  tell.current = onState
  useEffect(() => tell.current?.({ busy, why, written }), [busy, why, written])
  return (
    <form id={NEW_TASK_FORM_ID} className="flex min-h-0 flex-1 flex-col" onSubmit={e => { e.preventDefault(); void submit() }}>
      {/* Its name, then the page's one filled button at the top right. Below lg the form's top bar carries both. */}
      {!inDialog && <header aria-label="New task" className={`flex min-h-[52px] shrink-0 items-center gap-2 border-b border-border-subtle bg-surface-1 px-6 py-2 max-sm:px-3 ${topBarOnPhone ? 'max-lg:hidden' : ''}`}>
        <h1 className="text-body font-medium text-text-primary">New task</h1>
        <div className="ml-auto flex items-center gap-2">
          <Button type="button" variant="secondary" onClick={onCancel}>Cancel</Button>
          {!locked && <Button type="submit" disabled={busy || !!why} title={why}>{busy ? 'Creating…' : 'Create task'}</Button>}
        </div>
      </header>}
      {locked ? <PageRoleLine projectId={project.id} when framed={false} className="px-6 py-4 max-sm:px-3" /> : <fieldset
        className="grid min-h-0 min-w-0 flex-1 content-start gap-x-6 gap-y-4 overflow-auto px-6 py-4 max-sm:px-3 lg:grid-cols-[minmax(0,1fr)_17rem]"
      >
        <div className="flex min-w-0 flex-col gap-4 lg:col-start-1 lg:row-start-1">
          <div>
            <label htmlFor="nt-title" className={LABEL}>Title</label>
            <input
              id="nt-title" ref={title} required autoFocus value={values.title}
              onChange={e => change({ title: e.target.value })}
              className={`${CONTROL_HEIGHT} w-full rounded-lg px-2.5 text-small ${FIELD}`}
            />
          </div>
          <div className="flex min-h-0 flex-col lg:flex-1">
            <span className={LABEL}>Description</span>
            <NewTaskDescription
              value={values.description} onChange={description => change({ description })}
              onImages={seesWork ? files => change({ files: [...values.files, ...files] }) : undefined}
            />
            {cutOff && <Nudge place="meta">You can’t add tasks to {project.name} any more. Choose another project, or copy what you wrote.</Nudge>}
            {leftOut.length > 0 && <Nudge place="meta">{leftOut.join(' ')}</Nudge>}
          </div>
        </div>
        <aside aria-label="Details" className="min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:border-l lg:border-border-subtle lg:pl-4">
          <button
            type="button" aria-expanded={detailsOpen} onClick={() => setDetailsOpen(o => !o)}
            className={`flex min-h-11 w-full items-center gap-2 rounded-lg border border-border px-3 py-2 text-left text-small text-text-secondary ${FOCUS_RING} lg:hidden`}
          >
            <span className="font-medium text-text-primary">Details</span>
            <span className="min-w-0 truncate">· {detailsSummary(values, types, agents)}</span>
            {detailsOpen
              ? <ChevronUp size={14} aria-hidden className="ml-auto shrink-0 text-text-muted" />
              : <ChevronDown size={14} aria-hidden className="ml-auto shrink-0 text-text-muted" />}
          </button>
          <div className={`${detailsOpen ? 'mt-4 block' : 'hidden'} lg:mt-0 lg:block`}>
            <NewTaskDetails values={values} onChange={change} types={types} agents={agents} project={project} projects={projects} onProject={moveTo} settled={settled} seesWork={seesWork} sprints={sprints} fields={fields} renderModel={renderModel} owners={owners} onOwnersAgain={onOwnersAgain}
              renderWorkspace={() => renderWorkspace({ value: values.workspaceId, onChange: workspaceId => change({ workspaceId }) })}
            />
          </div>
        </aside>
        <label className="flex items-center gap-2 self-start text-small text-text-secondary max-sm:min-h-11 lg:col-start-1 lg:row-start-2">
          <input type="checkbox" className="h-4 w-4 accent-accent" checked={createMore} onChange={e => setCreateMore(e.target.checked)} />
          Create more
        </label>
      </fieldset>}
      <ShowAttention kind="alert" text={failure?.text ?? null} title="The task wasn’t created" retry={failure?.final ? undefined : () => void submit()} onClose={() => setFailure(null)} />
    </form>
  )
}
