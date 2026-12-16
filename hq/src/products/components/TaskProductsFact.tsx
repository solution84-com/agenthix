import { Link } from 'react-router'
import { X } from 'lucide-react'
import { useAction, useQuery, getProjectProducts, setTaskProducts } from 'wasp/client/operations'
import { TaskFact } from '@agenthix/ui/tasks'
import { FOCUS_RING, NativeSelect } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { settingsTabHref } from '../../projects/pages/settings/SettingsTabs'
import type { TaskChange } from '../../projects/components/TaskFactsPanel'

type Node = { id: string; name: string; children: Node[]; status?: string }

/** Each product the project names, with everything under it, indented by depth, for one list. */
export function productChoices(nodes: readonly Node[], depth = 0): Array<{ id: string; name: string; label: string; retired: boolean }> {
  return nodes.flatMap(n => [
    { id: n.id, name: n.name, label: `${' '.repeat(depth)}${n.name}`, retired: n.status === 'sunset' },
    ...productChoices(n.children, depth + 1),
  ])
}

/** The products chosen, each with its own Take off. */
export function ProductChips({ products, onTakeOff }: { products: ReadonlyArray<{ id: string; name: string }>; onTakeOff: (id: string) => void }) {
  if (products.length === 0) return null
  return (
    <ul className="mb-1.5 flex flex-wrap gap-1.5">
      {products.map(p => (
        <li key={p.id} className="flex items-center gap-1 rounded-md border border-border bg-surface-2 py-0.5 pl-2 pr-0.5 text-small text-text-primary">
          <span className="truncate">{p.name}</span>
          <button
            type="button" aria-label={`Take off ${p.name}`} onClick={() => onTakeOff(p.id)}
            className={`rounded p-0.5 text-text-muted hover:text-text-primary ${FOCUS_RING}`}
          >
            <X size={12} aria-hidden />
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * A task's products (rule 7): any the project names, or ones under them, several allowed; its own, never its parent's.
 * Each change applies at once; a failure opens the centred dialog with Try again. Empty: the project works on no products
 * yet, and its admins are offered Add products. A read of the project's products that failed is said in place, never as
 * "None".
 */
export function TaskProductsFact({ task, project, why, admin, change, onChanged }: {
  task: { id: string; projectId: string; productIds?: string[] }
  project: { name: string; key?: string }
  /** Why they may not change it; undefined where they may. */
  why?: string
  admin: boolean
  change: TaskChange
  onChanged: () => void
}) {
  const query = useQuery(getProjectProducts, { projectId: task.projectId })
  const read = useBackgroundRead(query, { what: "The project's products" })
  const save = useAction(setTaskProducts)
  const chosen = task.productIds ?? []
  const choices = productChoices(query.data?.products ?? [])
  const nameOf = new Map(choices.map(c => [c.id, c.name]))
  const set = (productIds: string[]) => change('The products', async () => { await save({ taskId: task.id, productIds }); onChanged() })
  const named = chosen.map(id => ({ id, name: nameOf.get(id) ?? `A product ${project.name} no longer works on` }))

  if (read.failedWithoutData) return <TaskFact label="Products">{read.nudge}</TaskFact>
  if (why) return named.length > 0 ? <TaskFact label="Products">{named.map(p => p.name).join(', ')}</TaskFact> : null
  if (!query.data) return <TaskFact label="Products"><span className="text-small text-text-muted">…</span></TaskFact>
  if (choices.length === 0 && named.length === 0) {
    return (
      <TaskFact label="Products">
        <span className="text-small text-text-muted">
          {project.name} works on no products yet.
          {admin && project.key && <> <Link to={settingsTabHref(project.key, 'general')} className={`rounded text-link hover:underline ${FOCUS_RING}`}>Add products</Link></>}
        </span>
      </TaskFact>
    )
  }
  // Retired products are no longer offered for new work; one it names already stays named.
  const offered = choices.filter(c => !chosen.includes(c.id) && !c.retired)
  return (
    <TaskFact label="Products">
      <ProductChips products={named} onTakeOff={id => set(chosen.filter(c => c !== id))} />
      {offered.length > 0 && (
        <NativeSelect size="sm" aria-label="Add a product" value="" onChange={e => { if (e.target.value) set([...chosen, e.target.value]) }}>
          <option value="">{named.length > 0 ? 'Add another…' : 'None · Add a product…'}</option>
          {offered.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
        </NativeSelect>
      )}
      {read.nudge}
    </TaskFact>
  )
}
