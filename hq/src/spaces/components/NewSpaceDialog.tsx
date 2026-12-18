import { useId, useState } from 'react'
import { useNavigate } from 'react-router'
import { X } from 'lucide-react'
import { useAction, createSpace } from 'wasp/client/operations'
import { useAuth } from 'wasp/client/auth'
import { Button, FOCUS_RING, FormField, Input, Modal, Textarea } from '@agenthix/ui/primitives'
import { useAttention } from '../../shared/components/AttentionDialog'
import { pressFailureWords } from '../../shared/failureWords'
import type { PersonToChoose } from '../../conversations/components/members/peopleToChoose'
import { PersonChooser } from './PersonChooser'
import { isKeyTakenFailure, keyTakenWords, spaceKeyProblem, suggestSpaceKey } from './spaceWords'
import { spaceHref } from '../../shared/components/sidebar/spaceNav'
import { useUsername } from '../../shared/useUsername'

/**
 * New space (N9), for org admins; hq refuses anyone else. A name, a key that follows the name until the person types
 * in it, an optional description, and at least one admin. Creating it opens its Overview, with no projects yet.
 * It opens with the person making it chosen as an admin, which they may undo: being an org admin makes no one a
 * space's admin, but whoever makes one usually runs it.
 */
export function NewSpaceDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const make = useAction(createSpace)
  const navigate = useNavigate()
  const attention = useAttention()
  const formId = useId()
  const [name, setName] = useState('')
  const [typedKey, setTypedKey] = useState<string | null>(null)
  const [description, setDescription] = useState('')
  const { data: me } = useAuth()
  const username = useUsername()
  // Null until the person changes the admins: until then they are the person making it.
  const [chosen, setChosen] = useState<PersonToChoose[] | null>(null)
  const myName = me?.displayName?.trim() || username
  const admins: PersonToChoose[] = chosen ?? (me ? [{ userId: me.id, name: myName ? `${myName} (you)` : 'You', avatarUrl: me.avatarUrl ?? null }] : [])
  const setAdmins = (next: PersonToChoose[]) => setChosen(next)
  const [busy, setBusy] = useState(false)
  // The key hq refused as taken: shown under the field until the key changes.
  const [takenKey, setTakenKey] = useState<string | null>(null)

  const key = typedKey ?? suggestSpaceKey(name)
  const keyProblem = key ? spaceKeyProblem(key) ?? (key === takenKey ? keyTakenWords(key) : null) : null
  const ready = name.trim() !== '' && key !== '' && !keyProblem && admins.length > 0

  const close = () => {
    setName(''); setTypedKey(null); setDescription(''); setChosen(null); setBusy(false); setTakenKey(null)
    onClose()
  }

  const submit = async () => {
    setBusy(true)
    try {
      const made = await make({ name: name.trim(), key, description: description.trim() || null, adminIds: admins.map(a => a.userId) })
      close()
      navigate(spaceHref({ kind: 'TEAM', key: made.key }))
    } catch (err) {
      setBusy(false)
      if (isKeyTakenFailure(err)) { setTakenKey(key); return }
      attention.show({ title: 'The space was not created', text: pressFailureWords(err), retry: () => void submit() })
    }
  }

  return (
    // Bounded: with a long list of people its fields scroll and Create space stays in view under them.
    <Modal open={open} onClose={close} title="New space" bounded footer={(
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={close}>Cancel</Button>
        <Button type="submit" form={formId} disabled={busy || !ready}>{busy ? 'Creating…' : 'Create space'}</Button>
      </div>
    )}>
      <form id={formId} onSubmit={e => { e.preventDefault(); if (ready && !busy) void submit() }} className="space-y-4">
        <p className="text-small text-text-secondary">A space groups projects. Its admins add its people and create its projects.</p>
        <FormField label="Name" htmlFor="space-name">
          <Input id="space-name" value={name} onChange={e => setName(e.target.value)} required />
        </FormField>
        <FormField label="Key" htmlFor="space-key" hint={keyProblem ? undefined : `Its address: /spaces/${key || '…'}`} error={keyProblem ?? undefined}>
          <Input id="space-key" value={key} onChange={e => setTypedKey(e.target.value.toLowerCase())} />
        </FormField>
        <FormField label="Description (optional)" htmlFor="space-description">
          <Textarea id="space-description" rows={2} value={description} onChange={e => setDescription(e.target.value)} />
        </FormField>
        <fieldset className="space-y-2">
          <legend className="text-small font-medium text-text-primary">Admins</legend>
          {admins.length === 0
            ? <p className="text-small text-text-muted">Choose at least one person to manage it.</p>
            : (
              <ul aria-label="Chosen admins" className="flex flex-wrap gap-2">
                {admins.map(a => (
                  <li key={a.userId} className="inline-flex items-center gap-1 rounded-full bg-chip px-2.5 py-1 text-small text-text-primary">
                    {a.name}
                    <button type="button" aria-label={`Remove ${a.name}`} onClick={() => setAdmins(admins.filter(x => x.userId !== a.userId))} className={`rounded-full ${FOCUS_RING}`}>
                      <X size={12} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          <PersonChooser label="Find an admin" leftOut={new Set(admins.map(a => a.userId))} onPick={p => setAdmins([...admins, p])} />
        </fieldset>
      </form>
      {attention.dialog}
    </Modal>
  )
}
