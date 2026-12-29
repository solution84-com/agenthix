import { useState } from 'react'
import { useAction, useQuery, erasePerson, getErasedProjectCount, getFilesThatStay } from 'wasp/client/operations'
import { Modal, Button, Input } from '@agenthix/ui/primitives'
import { FilesThatStay } from '../../../sites/components/FilesThatStay'
import { eraseConfirmationMatches } from './peopleFormat'
import { useAttentionWhen } from '@agenthix/ui/attention'
import { pressFailureWords } from '../../../shared/failureWords'

type Person = { userId: string; name: string; handle: string | null }

export function ErasePersonDialog({ person, open, onClose }: { person: Person; open: boolean; onClose: () => void }) {
  const erase = useAction(erasePerson)
  const { data: projects } = useQuery(getErasedProjectCount, { userId: person.userId }, { enabled: open })
  const [left, setLeft] = useState<string[] | null>(null)
  const { data: stays, error: unknown } = useQuery(getFilesThatStay, { userId: person.userId }, { enabled: open && left === null })
  const others = projects?.count ?? 0
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const errorDialog = useAttentionWhen(error, { kind: 'alert' })
  const [busy, setBusy] = useState(false)

  async function submit() {
    setBusy(true)
    setError(null)
    try { const done = await erase({ userId: person.userId, confirm: typed }); if (done?.stays?.length) setLeft(done.stays); else onClose() } catch (e) { setError(pressFailureWords(e)) } finally { setBusy(false) }
  }

  if (left) {
    return (
      <Modal open={open} onClose={onClose} title="Their data is erased">
        <FilesThatStay lines={left} />
        <div className="mt-4 flex justify-end"><Button onClick={onClose}>Close</Button></div>
      </Modal>
    )
  }

  return (
    <Modal open={open} onClose={onClose} title={`Erase ${person.name}'s data`}>
      <div className="space-y-4 text-body text-text-secondary">
        <div>
          <p className="font-medium text-text-primary">Deleted</p>
          <p>Their private conversations, space and files, memory, connections, model logins, name and picture.</p>
          {others > 0 && (
            <p>{others} other personal {others === 1 ? 'project' : 'projects'} they made, with {others === 1 ? 'its' : 'their'} conversations, tasks and files.</p>
          )}
        </div>
        <div>
          <p className="font-medium text-text-primary">Stays</p>
          <p>Tasks, comments and task runs stay with their projects, with the name replaced by <em>Former member</em>.</p>
          <div className="mt-2 empty:hidden"><FilesThatStay lines={stays} failed={!!unknown} /></div>
        </div>
        <p className="font-medium text-danger">This cannot be undone.</p>
        <div>
          <label htmlFor="erase-confirm" className="mb-1 block text-small font-medium">Type {person.name} to confirm</label>
          <Input id="erase-confirm" value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" />
        </div>
        {errorDialog}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button variant="danger" disabled={busy || !eraseConfirmationMatches(person, typed)} onClick={() => void submit()}>
            {busy ? 'Erasing…' : 'Erase their data'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
