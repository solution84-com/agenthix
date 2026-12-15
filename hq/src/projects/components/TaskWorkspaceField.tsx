import type { ReactNode } from 'react'
import { getTaskWorkspaces, useQuery } from 'wasp/client/operations'
import { NativeSelect } from '@agenthix/ui/primitives'
import { TaskFact } from '@agenthix/ui/tasks'
import { retryUnlessDenied } from '../place/retryUnlessDenied'

type Choices = { current: string | null; workspaces: { id: string; name: string; git: boolean }[] }

/**
 * Whether the Code workspace is offered at all (tasks.md T3a): where the project has a workspace that uses Git, or the
 * task has a workspace already, whatever it is.
 */
export function offersCodeWorkspace(choices: Choices | undefined): boolean {
  return !!choices && (choices.current !== null || choices.workspaces.some(w => w.git))
}

/** What is offered: None, the project's workspaces that use Git, and the task's own workspace if it has none of that kind. */
function offered(choices: Choices | undefined) {
  return (choices?.workspaces ?? []).filter(w => w.git || w.id === choices?.current)
}

/** The choice for a task's Code workspace: None, or a workspace of the project that uses Git. */
export function TaskWorkspaceSelect({ projectId, taskId, value, onChange, disabled, title }: {
  projectId: string
  taskId?: string
  /** The workspace's id, or '' for None; undefined shows the task's own. */
  value?: string
  onChange: (workspaceId: string | null) => void
  disabled?: boolean
  /** Why it is greyed, where it is. */
  title?: string
}) {
  const { data } = useQuery(getTaskWorkspaces, { projectId, taskId: taskId ?? null }, { retry: retryUnlessDenied })
  const shown = value ?? data?.current ?? ''
  return (
    <NativeSelect size="sm" aria-label="Code workspace" value={shown} title={title} disabled={disabled || !data} onChange={e => onChange(e.target.value || null)}>
      <option value="">None</option>
      {offered(data).map(w => <option key={w.id} value={w.id}>{w.name}</option>)}
    </NativeSelect>
  )
}

/** What the choice means, said under it, so code work is not left without a branch by accident. */
export function taskWorkspaceHint(choices: Choices | undefined, chosen: string): string | null {
  const all = choices?.workspaces ?? []
  const code = all.filter(w => w.git)
  if (all.find(w => w.id === chosen)?.git) return 'Its runs work on a branch of their own, which you merge into main.'
  if (chosen !== '' || code.length === 0) return null
  return `If this task changes code, ${code.length === 1 ? `choose ${code[0].name}` : 'choose the workspace with Git it is for'}.`
}

/** A task's own Code workspace, in its details: nothing where the project has none and the task has none. */
export function TaskCodeWorkspaceFact({ projectId, taskId, disabled, onChange }: {
  projectId: string
  taskId: string
  /** They may not change it: its name as text. */
  disabled?: boolean
  onChange: (workspaceId: string | null) => void
}): ReactNode {
  const { data } = useQuery(getTaskWorkspaces, { projectId, taskId }, { retry: retryUnlessDenied })
  if (!offersCodeWorkspace(data)) return null
  // Who may not change it reads its name, and nothing where it has none (tasks.md T5a).
  if (disabled) {
    const current = data?.workspaces.find(w => w.id === data.current)
    return current ? <TaskFact label="Code workspace">{current.name}</TaskFact> : null
  }
  const hint = taskWorkspaceHint(data, data?.current ?? '')
  return (
    <TaskFact label="Code workspace">
      <TaskWorkspaceSelect projectId={projectId} taskId={taskId} onChange={onChange} />
      {hint && <p className="mt-1 text-micro text-text-muted" data-testid="task-workspace-hint">{hint}</p>}
    </TaskFact>
  )
}

/**
 * The create form's field, labelled as the model field beside it is. It starts at None, always, and is there only where
 * the project has a workspace that uses Git.
 */
export function TaskWorkspaceField({ projectId, value, onChange, disabled }: {
  projectId: string
  /** The person's choice: a workspace's id, or '' for None. */
  value: string
  onChange: (workspaceId: string | null) => void
  disabled?: boolean
}) {
  const { data } = useQuery(getTaskWorkspaces, { projectId, taskId: null }, { retry: retryUnlessDenied })
  if (!offersCodeWorkspace(data)) return null
  const hint = taskWorkspaceHint(data, value)
  return (
    <div>
      <span className="block text-micro font-medium uppercase tracking-wide text-text-muted mb-1.5">Code workspace</span>
      <TaskWorkspaceSelect projectId={projectId} value={value} onChange={onChange} disabled={disabled} />
      {hint && <p className="mt-1 text-micro text-text-muted" data-testid="task-workspace-hint">{hint}</p>}
    </div>
  )
}
