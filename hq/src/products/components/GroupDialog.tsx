import { useEffect, useState } from 'react'
import { useAction, useQuery, createProduct, updateProduct, createProgram, updateProgram, getProducts } from 'wasp/client/operations'
import { Button, FormField, Input, Modal, NativeSelect, Textarea } from '@agenthix/ui/primitives'
import { WORDS, type Group, type GroupKind } from './groupKinds'
import { ShowAttention } from '@agenthix/ui/attention'
import { pressFailureWords } from '../../shared/failureWords'
import { forestOrder, selfAndAncestors, subtreeIds, type ProductNode } from '../productTree'

/** A product or program made, or its name, description (a program's goal) and status changed. Organisation admins only; the server refuses anyone else. */
export function GroupDialog({ kind, open, group, onClose, onSaved }: {
  kind: GroupKind
  open: boolean
  group?: Group
  onClose: () => void
  onSaved: (slug: string) => void
}) {
  const words = WORDS[kind]
  const createProductFn = useAction(createProduct)
  const updateProductFn = useAction(updateProduct)
  const createProgramFn = useAction(createProgram)
  const updateProgramFn = useAction(updateProgram)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [status, setStatus] = useState<string>(words.statuses[0][0])
  const [parentId, setParentId] = useState('')
  const { data: products } = useQuery(getProducts, undefined, { enabled: open && kind === 'product' })
  // A product can't sit under itself or anything under it (rule 1): those are left out of the picker.
  const nodes = (products ?? []) as ProductNode[]
  const excluded = group ? subtreeIds(nodes, group.id) : new Set<string>()
  const byId = new Map(nodes.map(n => [n.id, n]))
  const parents = forestOrder(nodes).filter(id => !excluded.has(id)).map(id => ({ id, name: byId.get(id)!.name, depth: selfAndAncestors(nodes, id).length - 1 }))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!open) return
    setName(group?.name ?? ''); setDescription(group?.description ?? ''); setStatus(group?.status ?? words.statuses[0][0]); setParentId(group?.parentId ?? ''); setError('')
  }, [open, group, words])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const text = description.trim()
      let slug: string
      if (kind === 'product') {
        slug = group
          ? (await updateProductFn({ productId: group.id, name: name.trim(), description: text || null, status: status as 'active' | 'sunset', parentId: parentId || null })).slug
          : (await createProductFn({ name: name.trim(), description: text || undefined, status: status as 'active' | 'sunset', parentId: parentId || null })).slug
      } else {
        slug = group
          ? (await updateProgramFn({ programId: group.id, name: name.trim(), description: text || null, status: status as 'planning' | 'active' | 'archived' })).slug
          : (await createProgramFn({ name: name.trim(), description: text || undefined, status: status as 'planning' | 'active' | 'archived' })).slug
      }
      onSaved(slug)
      onClose()
    } catch (err) {
      setError(pressFailureWords(err, `Could not save the ${words.one}`))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={group ? (kind === 'product' ? `${group.name} settings` : `Edit the ${words.one}`) : `New ${words.one}`}>
      <form onSubmit={e => void submit(e)} className="space-y-4">
        <FormField label="Name" htmlFor="group-name"><Input id="group-name" value={name} onChange={e => setName(e.target.value)} required /></FormField>
        <FormField label={words.describe} htmlFor="group-description"><Textarea id="group-description" rows={2} value={description} onChange={e => setDescription(e.target.value)} /></FormField>
        {kind === 'product' && (
          <FormField label="Parent product" htmlFor="group-parent">
            <NativeSelect id="group-parent" value={parentId} onChange={e => setParentId(e.target.value)}>
              <option value="">None: it is a product tree of its own</option>
              {parents.map(p => <option key={p.id} value={p.id}>{`${'\u2003'.repeat(p.depth)}${p.name}`}</option>)}
            </NativeSelect>
            {group && <p className="mt-1 text-micro text-text-muted">Changing its parent changes no task, only where its tasks roll up.</p>}
          </FormField>
        )}
        <FormField label="Status" htmlFor="group-status">
          <NativeSelect id="group-status" value={status} onChange={e => setStatus(e.target.value)}>
            {words.statuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </NativeSelect>
        </FormField>
        <ShowAttention kind="alert" text={error} title="The group was not saved" onClose={() => setError('')} />
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy || !name.trim()}>{busy ? 'Saving…' : group ? 'Save' : 'Create'}</Button>
        </div>
      </form>
    </Modal>
  )
}
