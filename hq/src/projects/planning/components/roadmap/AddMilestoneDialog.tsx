import { useState, type FormEvent } from 'react'
import { createMilestone, useAction } from 'wasp/client/operations'
import { Button, DateField, FormField, Input, Modal, NativeSelect } from '@agenthix/ui/primitives'
import { useAttention } from '../../../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../../../shared/failureWords'
import { projectLabel, type ListedProject } from '../../roadmapProjects'

/**
 * A new milestone (RD7): a name, a date if there is one, and its project, asked only where the roadmap is of more than
 * one. `projects`: those the person plans in. What was typed stays until it is added.
 */
export function AddMilestoneDialog({ projects, asksProject, onClose }: {
  projects: readonly ListedProject[]
  /** Whether to ask which; not on the roadmap of one. */
  asksProject: boolean
  onClose: () => void
}) {
  const [name, setName] = useState('')
  const [date, setDate] = useState('')
  const [chosen, setChosen] = useState((projects.find(p => !p.personalSpace) ?? projects[0]!).id)
  const [busy, setBusy] = useState(false)
  const add = useAction(createMilestone)
  const attention = useAttention()
  const save = async () => {
    setBusy(true)
    try {
      await add({ projectId: chosen, name: name.trim(), date: date || null })
      onClose()
    } catch (e) {
      attention.show({ title: 'The milestone wasn’t added', text: pressFailureWords(e, 'That did not work.'), retry: () => void save() })
      setBusy(false)
    }
  }
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (name.trim() && !busy) void save()
  }
  return (
    <>
      <Modal open onClose={onClose} title="Add milestone">
        <form className="space-y-4" onSubmit={submit}>
          <FormField label="Name" htmlFor="milestone-name"><Input id="milestone-name" autoFocus maxLength={200} value={name} onChange={e => setName(e.target.value)} /></FormField>
          <FormField label="Date" htmlFor="milestone-date"><DateField id="milestone-date" emptyText="None" value={date} onChange={e => setDate(e.target.value)} /></FormField>
          {asksProject && (
            <FormField label="Project" htmlFor="milestone-project">
              <NativeSelect id="milestone-project" value={chosen} onChange={e => setChosen(e.target.value)}>
                {projects.map(p => <option key={p.id} value={p.id}>{projectLabel(p)}</option>)}
              </NativeSelect>
            </FormField>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy || !name.trim()}>Add</Button>
          </div>
        </form>
      </Modal>
      {attention.dialog}
    </>
  )
}
