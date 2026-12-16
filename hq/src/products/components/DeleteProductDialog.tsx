import { useState } from 'react'
import { useAction, useQuery, deleteProduct, getProductUse, updateProduct } from 'wasp/client/operations'
import { Button, ConfirmDialog, Modal } from '@agenthix/ui/primitives'
import { ShowAttention, useBackgroundRead } from '@agenthix/ui/attention'
import { pressFailureWords } from '../../shared/failureWords'

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

type Use = { name: string; children: number; projects: number; tasks: number; unseen: boolean }

/** What a force delete does, in the counts the viewer may see. */
export function forceWords(u: Use): string {
  const off = [u.projects > 0 ? plural(u.projects, 'project') : null, u.tasks > 0 ? plural(u.tasks, 'task') : null].filter(Boolean)
  return [
    off.length > 0 ? `It is taken off ${off.join(' and ')}` : null,
    u.children > 0 ? `its ${plural(u.children, 'child product')} ${u.children === 1 ? 'moves' : 'move'} up to its parent` : null,
    u.unseen ? 'and off work you can\'t see' : null,
  ].filter(Boolean).join(', ')
}

/**
 * Deleting a product (rule 4): one nothing uses is confirmed and deleted; one in use says what uses it and offers
 * Retire (it stays, no longer offered for new work), Force delete, or Cancel. Only organisation admins see it.
 */
export function DeleteProductDialog({ product, open, onClose, onDeleted }: {
  product: { id: string; name: string; status: string }
  open: boolean
  onClose: () => void
  onDeleted: () => void
}) {
  const use = useQuery(getProductUse, { productId: product.id }, { enabled: open })
  const read = useBackgroundRead(use, { what: 'What uses the product' })
  const remove = useAction(deleteProduct)
  const update = useAction(updateProduct)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ title: string; text: string } | null>(null)
  const u = use.data as Use | undefined
  const inUse = !!u && (u.children + u.projects + u.tasks > 0 || u.unseen)

  const press = async (what: 'delete' | 'force' | 'retire') => {
    setBusy(true)
    setProblem(null)
    try {
      if (what === 'retire') {
        await update({ productId: product.id, status: 'sunset' })
        onClose()
      } else {
        await remove({ productId: product.id, force: what === 'force' })
        onDeleted()
      }
    } catch (err) {
      const title = what === 'retire' ? 'The product was not retired' : 'The product was not deleted'
      setProblem({ title, text: pressFailureWords(err, what === 'retire' ? 'Could not retire the product' : 'Could not delete the product') })
    } finally {
      setBusy(false)
    }
  }

  const attention = <ShowAttention kind="alert" text={problem?.text ?? ''} title={problem?.title ?? ''} onClose={() => setProblem(null)} />
  if (!open) return null
  if (!u) {
    return (
      <Modal open onClose={onClose} title={`Delete ${product.name}?`}>
        {read.failedWithoutData ? read.nudge : <p aria-busy className="text-body text-text-muted">Checking what uses it…</p>}
        <div className="mt-5 flex justify-end"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button></div>
      </Modal>
    )
  }
  if (!inUse) {
    return (
      <>
        <ConfirmDialog
          open title={`Delete ${product.name}?`} description="Nothing uses it. It is deleted for good."
          confirmLabel="Delete" destructive busy={busy} onCancel={onClose} onConfirm={() => void press('delete')}
        />
        {attention}
      </>
    )
  }
  const usedBy = [
    u.projects > 0 ? plural(u.projects, 'project works', 'projects work') + ' on it' : null,
    u.tasks > 0 ? plural(u.tasks, 'task names', 'tasks name') + ' it' : null,
    u.children > 0 ? `it has ${plural(u.children, 'child product')}` : null,
    u.unseen ? 'work you can\'t see uses it' : null,
  ].filter(Boolean).join(', ')
  return (
    <Modal open onClose={onClose} title={`${product.name} is in use`}>
      <div className="space-y-3 text-body text-text-primary">
        <p>{usedBy.charAt(0).toUpperCase() + usedBy.slice(1)}.</p>
        {product.status !== 'sunset' && <p><span className="font-medium">Retire</span> keeps it and its history, and no longer offers it for new work.</p>}
        <p><span className="font-medium">Force delete</span> deletes it for good. {forceWords(u)}.</p>
      </div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        {product.status !== 'sunset' && <Button type="button" variant="secondary" disabled={busy} onClick={() => void press('retire')}>Retire</Button>}
        <Button type="button" variant="danger" disabled={busy} onClick={() => void press('force')}>Force delete</Button>
      </div>
      {attention}
    </Modal>
  )
}
