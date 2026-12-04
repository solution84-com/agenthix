import { useEffect, useState } from 'react'
import { useAction, updateProject } from 'wasp/client/operations'
import { DateField } from '@agenthix/ui/primitives'
import { Part, ReadOnlyValue } from './Part'
import { usePartSave } from './usePartSave'
import { datesLine, datesProblem, dayValue } from '../../screen/projectDays'
import type { SettingsProject } from './types'

/**
 * A project's start and finish (spaces spec S17), its admins' to set. Each saves as it is changed; a finish before
 * the start is said beside the part and not sent. Neither means ongoing. They start and stop nothing.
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

  const change = (which: 'startsOn' | 'finishesOn', value: string) => {
    const next = { ...draft, [which]: value }
    setDraft(next)
    const problem = datesProblem(next.startsOn, next.finishesOn)
    if (problem) { save.fail(problem); return }
    save.clear()
    // A save that failed puts the day back as stored: the field never shows a date that was not saved.
    void save.save(() => update({ projectId: project.id, [which]: value || null }), 'The dates could not be changed')
      .then(saved => { if (!saved) setDraft(d => ({ ...d, [which]: stored[which] })) })
  }

  return (
    <Part label="Dates" htmlFor="set-starts" save={save} hint={(draft.startsOn || draft.finishesOn ? 'They start and stop nothing.' : 'With no dates it is ongoing.')}>
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1 text-micro text-text-muted">
          <span className="block">Starts</span>
          <DateField id="set-starts" aria-label="Starts" value={draft.startsOn} emptyText="Not set" disabled={save.state === 'saving'} onChange={e => change('startsOn', e.target.value)} />
        </label>
        <label className="space-y-1 text-micro text-text-muted">
          <span className="block">Finishes</span>
          <DateField id="set-finishes" aria-label="Finishes" value={draft.finishesOn} emptyText="Not set" disabled={save.state === 'saving'} onChange={e => change('finishesOn', e.target.value)} />
        </label>
      </div>
    </Part>
  )
}
