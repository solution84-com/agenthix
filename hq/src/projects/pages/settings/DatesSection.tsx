import { useEffect, useState } from 'react'
import { useAction, updateProject } from 'wasp/client/operations'
import { DateField, FormField } from '@agenthix/ui/primitives'
import { Part, ReadOnlyValue } from './Part'
import { usePartSave } from './usePartSave'
import { datesLine, datesProblem, dayValue } from '../../screen/projectDays'
import type { SettingsProject } from './types'

/**
 * A project's start and finish (spaces spec S17), its admins' to set. Each saves as it is changed; a finish before
 * the start is said under the Finishes field, as New project says it, and not sent: the field keeps the day until it
 * is fixed. Neither means ongoing. They start and stop nothing.
 */
export function DatesSection({ project, canEdit }: { project: SettingsProject; canEdit: boolean }) {
  const update = useAction(updateProject)
  const save = usePartSave()
  const stored = { startsOn: dayValue(project.startsOn), finishesOn: dayValue(project.finishesOn) }
  const [draft, setDraft] = useState(stored)
  useEffect(() => setDraft(stored), [stored.startsOn, stored.finishesOn])

  if (!canEdit) {
    return (
      <Part label="Dates" htmlFor="set-dates">
        <ReadOnlyValue id="set-dates">{datesLine(project.startsOn, project.finishesOn)}</ReadOnlyValue>
      </Part>
    )
  }

  const problem = datesProblem(draft.startsOn, draft.finishesOn)

  const change = (which: 'startsOn' | 'finishesOn', value: string) => {
    const next = { ...draft, [which]: value }
    setDraft(next)
    if (datesProblem(next.startsOn, next.finishesOn)) return
    // The day changed, and the other too when it differs from what is stored: a day refused before this change was
    // never saved, and would otherwise show as if it were.
    const other = which === 'startsOn' ? 'finishesOn' : 'startsOn'
    const sent: Array<'startsOn' | 'finishesOn'> = next[other] === stored[other] ? [which] : [which, other]
    const changes = Object.fromEntries(sent.map(k => [k, next[k] || null]))
    // A save that failed puts the days back as stored: the fields never show a date that was not saved.
    void save.save(() => update({ projectId: project.id, ...changes }), 'The dates could not be changed')
      .then(saved => { if (!saved) setDraft(d => ({ ...d, ...Object.fromEntries(sent.map(k => [k, stored[k]])) })) })
  }

  return (
    <Part label="Dates" htmlFor="set-starts" save={save} hint={(draft.startsOn || draft.finishesOn ? 'They start and stop nothing.' : 'With no dates it is ongoing.')}>
      <div className="grid grid-cols-2 gap-3">
        <FormField label="Starts" htmlFor="set-starts">
          <DateField id="set-starts" aria-label="Starts" value={draft.startsOn} emptyText="Not set" disabled={save.state === 'saving'} onChange={e => change('startsOn', e.target.value)} />
        </FormField>
        <FormField label="Finishes" htmlFor="set-finishes" error={problem ?? undefined}>
          <DateField id="set-finishes" aria-label="Finishes" value={draft.finishesOn} emptyText="Not set" disabled={save.state === 'saving'} onChange={e => change('finishesOn', e.target.value)} />
        </FormField>
      </div>
    </Part>
  )
}
