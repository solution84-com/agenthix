import { useRef, useState, type FormEvent } from 'react'
import type { TaskTypeView } from '@agenthix/core'
import { getTaskTypes, useQuery } from 'wasp/client/operations'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { Button, DateField, FormField, Input, Modal, NativeSelect } from '@agenthix/ui/primitives'
import { useAttention } from '../../../../shared/components/AttentionDialog'
import { pressFailureAnd, tryAgain } from '../../../../shared/failureWords'
import { createNewTask, freshProgress } from '../../../newTask/createNewTask'
import { emptyNewTask, typeLike, type ChosenMilestone, type TypeWanted } from '../../../newTask/newTaskState'
import { useNewTaskActions } from '../../../newTask/useNewTaskActions'
import { sameSide } from '../../../newTask/privateTasks'
import { isOwn, projectLabel, type ListedProject } from '../../roadmapProjects'
import { MilestonePicker } from '../pickers/MilestonePicker'
import { willSee } from '../pickers/usePicking'
import { CreateSubtask } from '../task/CreateSubtask'

/**
 * A new epic or initiative (RD7): its name, project, milestone and due date. More details goes on with what is here in New
 * task's own form. What was typed stays until it is made.
 */
export function NewCardDialog({ type, projects, asksProject, onMade, onClose }: {
  type: TypeWanted
  projects: readonly ListedProject[]
  asksProject: boolean
  onMade: (id: string) => void
  onClose: () => void
}) {
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [projectId, setProjectId] = useState((projects.find(p => !p.personalSpace) ?? projects[0]!).id)
  const [milestone, setMilestone] = useState<ChosenMilestone | null>(null)
  const [busy, setBusy] = useState(false)
  const [details, setDetails] = useState(false)
  const actions = useNewTaskActions()
  // A try that failed after the task was made carries on from there.
  const progress = useRef(freshProgress())
  const attention = useAttention()
  const query = useQuery(getTaskTypes, { projectId, offered: true })
  const read = useBackgroundRead(query, { what: 'The project’s types' })
  const types = query.data as TaskTypeView[] | undefined
  const here = types && typeLike(types, type)
  const project = projects.find(p => p.id === projectId)!
  // Their own private tasks and a milestone others read aren't offered together, whichever is chosen first (RD10b).
  const offered = projects.filter(p => !milestone || sameSide({ own: isOwn(p) }, { own: isOwn(project) }))
  const word = type.name.toLowerCase()
  const why = types && !here ? `${projectLabel(project)} has no ${word}s: its type was archived.` : undefined

  const save = async (): Promise<void> => {
    if (!here) return
    setBusy(true)
    try {
      const made = await createNewTask(projectId, { ...emptyNewTask({ title, due, milestone: milestone ?? undefined, typeId: here.id }, types) }, null, actions, progress.current, false)
      onMade(made.id)
      onClose()
    } catch (e) {
      const what = progress.current.taskId ? 'Its due date wasn’t set' : `The ${word} wasn’t added`
      // It is there by now, without its date: that is said, and it is in sight.
      if (progress.current.taskId) onMade(progress.current.taskId)
      attention.show({ title: what, text: pressFailureAnd(e, 'That did not work.', progress.current.taskId ? `The ${word} was added.` : undefined), ...tryAgain(e, () => void save()) })
      setBusy(false)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (title.trim() && !busy) void save()
  }
  if (details) {
    return (
      <CreateSubtask
        to={{ kind: 'none' }} project={{ id: project.id, key: project.key, name: projectLabel(project), own: isOwn(project) }} start={{ title, type, due, milestone: milestone ?? undefined }}
        onMade={made => onMade(made.id)} onClose={onClose}
      />
    )
  }
  return (
    <>
      <Modal open onClose={onClose} title={`New ${word}`}>
        <form className="space-y-4" onSubmit={submit}>
          <FormField label="Name" htmlFor="card-name"><Input id="card-name" autoFocus value={title} onChange={e => setTitle(e.target.value)} /></FormField>
          {asksProject && (
            <FormField label="Project" htmlFor="card-project">
              <NativeSelect id="card-project" value={projectId} disabled={progress.current.taskId !== null} onChange={e => setProjectId(e.target.value)}>
                {offered.map(p => <option key={p.id} value={p.id}>{projectLabel(p)}</option>)}
              </NativeSelect>
            </FormField>
          )}
          <div>
            <p className="mb-1 text-small font-medium text-text-primary">Milestone</p>
            <MilestonePicker
              none="None" project={{ id: project.id, name: projectLabel(project) }} value={milestone?.name ?? null}
              onPick={m => setMilestone({ id: m.id, name: m.name, projectId: m.project.id })} clear={milestone ? { words: 'None', onClear: () => setMilestone(null) } : undefined}
            />
            {milestone && milestone.projectId !== projectId && <p className="mt-1 text-micro text-text-muted">{willSee(projectLabel(project))}</p>}
          </div>
          <FormField label="Due" htmlFor="card-due"><DateField id="card-due" emptyText="None" value={due} onChange={e => setDue(e.target.value)} /></FormField>
          {read.nudge}
          {why && <p className="text-small text-text-secondary">{why}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" className="mr-auto" disabled={busy || progress.current.taskId !== null} onClick={() => setDetails(true)}>More details</Button>
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !title.trim() || !here} title={why}>Add</Button>
          </div>
        </form>
      </Modal>
      {attention.dialog}
    </>
  )
}
