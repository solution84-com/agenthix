import { useState } from 'react'
import { ArrowUp, X } from 'lucide-react'
import { useAction, useQuery, getProducts, getProjectProducts, setProjectProducts } from 'wasp/client/operations'
import { Button, NativeSelect } from '@agenthix/ui/primitives'
import { ShowAttention, isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { pressFailureWords } from '../../../shared/failureWords'
import { forestOrder, selfAndAncestors, type ProductNode } from '../../../products/productTree'
import { Part, ReadOnlyValue } from './Part'
import type { SettingsProject } from './types'

type Listed = ProductNode & { status: string }

/**
 * Settings › General › Products (rule 6): the products this project works on, from any of the organisation's product
 * trees, in the order its admins set. Its tasks name them, or products under them. Removing one a task names is refused,
 * saying how many (rule 8). Until the project's products are read nothing is drawn as "None", and changes wait: a save
 * names the whole list, so one made from a list not yet read would replace it.
 */
export function ProductsSection({ project, canEdit }: { project: SettingsProject; canEdit: boolean }) {
  const namedQuery = useQuery(getProjectProducts, { projectId: project.id })
  const { data: named, refetch } = namedQuery
  const read = useBackgroundRead(namedQuery, { what: "The project's products" })
  const allQuery = useQuery(getProducts, undefined, { enabled: canEdit })
  const allRead = useBackgroundRead(allQuery, { what: "The organisation's products" })
  const set = useAction(setProjectProducts)
  const [adding, setAdding] = useState('')
  const [problem, setProblem] = useState<{ words: string; retry?: () => void } | null>(null)
  // A save names the whole list, so the next waits for this one and its re-read: two quick changes keep both.
  const [saving, setSaving] = useState(false)
  const chosen = named?.products ?? []
  const ids = chosen.map(p => p.id)
  const all = (allQuery.data ?? []) as Listed[]
  const byId = new Map(all.map(p => [p.id, p]))
  // Retired products are no longer offered for new work.
  const offered = forestOrder(all).filter(id => !ids.includes(id) && byId.get(id)?.status !== 'sunset')

  const save = async (next: string[]) => {
    setProblem(null)
    setSaving(true)
    try {
      await set({ projectId: project.id, productIds: next })
      setAdding('')
    } catch (err) {
      setSaving(false)
      // Try again only where pressing again may work: a refusal (a product its tasks name) is final.
      setProblem({ words: pressFailureWords(err, 'The products were not changed.'), retry: isFinal(err) ? undefined : () => void save(next) })
      return
    }
    // A re-read after the change is not the change: its failure is the read's nudge, never "not changed".
    try { await refetch() } catch { /* the read's nudge says it */ } finally { setSaving(false) }
  }
  const up = (at: number) => { const next = [...ids]; [next[at - 1], next[at]] = [next[at]!, next[at - 1]!]; void save(next) }

  if (!named) {
    return <Part label="Products" htmlFor="set-products" labelHidden>{read.failedWithoutData ? read.nudge : <ReadOnlyValue id="set-products">…</ReadOnlyValue>}</Part>
  }
  if (!canEdit) {
    return (
      <Part label="Products" htmlFor="set-products" labelHidden>
        <ReadOnlyValue id="set-products">{chosen.length ? chosen.map(p => p.name).join(', ') : 'None'}</ReadOnlyValue>
        {read.nudge}
      </Part>
    )
  }
  return (
    <Part label="Products" htmlFor="add-product" labelHidden hint="Its tasks name these products, or products under them.">
      {chosen.length === 0 && <p className="text-small text-text-muted">It works on no product yet.</p>}
      {chosen.length > 0 && (
        <ol className="divide-y divide-border-subtle rounded-xl border border-border bg-card">
          {chosen.map((p, at) => (
            <li key={p.id} className="flex items-center gap-2 px-3 py-1.5 text-body text-text-primary">
              <span className="min-w-0 flex-1 truncate">
                {p.name}
                {p.children.length > 0 && <span className="text-small text-text-muted"> · {p.children.length} under it</span>}
                {p.status === 'sunset' && <span className="text-small text-text-muted"> · Retired</span>}
              </span>
              {at > 0 && (
                <Button type="button" size="sm" variant="ghost" aria-label={`Move ${p.name} up`} disabled={saving} onClick={() => up(at)}>
                  <ArrowUp size={14} aria-hidden />
                </Button>
              )}
              <Button type="button" size="sm" variant="ghost" aria-label={`Remove ${p.name}`} disabled={saving} onClick={() => void save(ids.filter(id => id !== p.id))}>
                <X size={14} aria-hidden />
              </Button>
            </li>
          ))}
        </ol>
      )}
      {read.nudge}
      <div className="flex gap-2">
        <NativeSelect id="add-product" aria-label="Add a product" value={adding} onChange={e => setAdding(e.target.value)}>
          <option value="">{allQuery.data ? 'Add a product…' : '…'}</option>
          {offered.map(id => (
            <option key={id} value={id}>{`${' '.repeat(selfAndAncestors(all, id).length - 1)}${byId.get(id)!.name}`}</option>
          ))}
        </NativeSelect>
        <Button type="button" variant="secondary" disabled={!adding || saving} onClick={() => void save([...ids, adding])}>Add</Button>
      </div>
      {allRead.nudge}
      <ShowAttention kind="alert" text={problem?.words ?? ''} title="The products were not changed" retry={problem?.retry} onClose={() => setProblem(null)} />
    </Part>
  )
}
