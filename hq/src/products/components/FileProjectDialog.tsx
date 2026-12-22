import { useState } from 'react'
import { useQuery, useAction, getProjects, updateProject } from 'wasp/client/operations'
import { Button, FormField, Modal, NativeSelect } from '@agenthix/ui/primitives'
import type { Group } from './groupKinds'
import { ShowAttention, useBackgroundRead } from '@agenthix/ui/attention'
import { ReadNudge } from '../../shared/siteRead'
import { pressFailureWords } from '../../shared/failureWords'

type ProjectRow = { id: string; name: string; programId: string | null; personalOwnerId: string | null }

/** File a project (every screen reviewed spec §3): an existing project is filed under the program. A project is in at most one. */
export function FileProjectDialog({ program, open, onClose }: { program: Group; open: boolean; onClose: () => void }) {
  const query = useQuery(getProjects, undefined, { enabled: open })
  const { data } = query
  const read = useBackgroundRead(query, { what: 'The projects' })
  const file = useAction(updateProject)
  const [projectId, setProjectId] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const choices: ProjectRow[] = (data ?? []).filter(p => !p.personalOwnerId && p.programId !== program.id)

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try { await file({ projectId, programId: program.id }); setProjectId(''); onClose() } catch (err) { setError(pressFailureWords(err, 'Could not file the project')) } finally { setBusy(false) }
  }

  return (
    <Modal open={open} onClose={onClose} title={`File a project under ${program.name}`}>
      <form onSubmit={e => void submit(e)} className="space-y-4">
        <p className="text-small text-text-secondary">Filing a project under a program only groups it; the program owns nothing and grants no one access.</p>
        <ReadNudge read={read} className="" />
        {!read.failedWithoutData && (
          <FormField label="Project" htmlFor="file-project">
            <NativeSelect id="file-project" value={projectId} onChange={e => setProjectId(e.target.value)} required>
              <option value="">{data ? 'Choose a project…' : 'Loading…'}</option>
              {choices.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </NativeSelect>
          </FormField>
        )}
        <ShowAttention kind="alert" text={error} title="The project was not filed" onClose={() => setError('')} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy || !projectId}>{busy ? 'Filing…' : 'File project'}</Button>
        </div>
      </form>
    </Modal>
  )
}
