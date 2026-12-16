import { useQuery, getProjectProducts } from 'wasp/client/operations'
import { TaskFact } from '@agenthix/ui/tasks'
import { NativeSelect } from '@agenthix/ui/primitives'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { ProductChips, productChoices } from './TaskProductsFact'

/**
 * The products a task being made is for (rule 7): any its project names, or ones under them, several allowed. Until
 * one is chosen it starts with the project's one product, when the project works on exactly one, as the server does.
 * A project that works on none says so, and nothing is asked.
 */
export function NewTaskProducts({ projectId, projectName, value, onChange }: {
  projectId: string
  projectName: string
  /** undefined: none chosen yet. */
  value: string[] | undefined
  onChange: (productIds: string[]) => void
}) {
  const query = useQuery(getProjectProducts, { projectId })
  const read = useBackgroundRead(query, { what: "The project's products" })
  const named = query.data?.products ?? []
  const choices = productChoices(named)
  const chosen = value ?? (named.length === 1 ? [named[0]!.id] : [])
  const nameOf = new Map(choices.map(c => [c.id, c.name]))
  const offered = choices.filter(c => !chosen.includes(c.id) && !c.retired)

  if (read.failedWithoutData) return <TaskFact label="Products">{read.nudge}</TaskFact>
  if (!query.data) return <TaskFact label="Products"><span className="text-small text-text-muted">…</span></TaskFact>
  if (choices.length === 0) return <TaskFact label="Products"><span className="text-small text-text-muted">{projectName} works on no products yet.</span></TaskFact>
  return (
    <TaskFact label="Products">
      <ProductChips products={chosen.map(id => ({ id, name: nameOf.get(id) ?? 'A product it no longer works on' }))} onTakeOff={id => onChange(chosen.filter(c => c !== id))} />
      {offered.length > 0 && (
        <NativeSelect size="sm" aria-label="Add a product" value="" onChange={e => { if (e.target.value) onChange([...chosen, e.target.value]) }}>
          <option value="">{chosen.length > 0 ? 'Add another…' : 'None · Add a product…'}</option>
          {offered.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
        </NativeSelect>
      )}
      {read.nudge}
    </TaskFact>
  )
}
