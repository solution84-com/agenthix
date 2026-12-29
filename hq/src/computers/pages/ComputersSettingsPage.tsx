import { useEffect, useId, useState } from 'react'
import { useQuery, useAction, getComputerSettings, updateComputerSettings } from 'wasp/client/operations'
import type { ComputerMemoryGb } from '@agenthix/core'
import { Button, CARD_CHOSEN, CARD_CLICKABLE, FormField, Input, Switch } from '@agenthix/ui/primitives'
import { useBackgroundRead, useToast } from '@agenthix/ui/attention'
import { CARD, CardHeading } from '../../model-access/pages/modelAccessParts'
import { OrgAdminHeading, OrgAdminPage } from '../../org/pages/OrgAdminPage'
import { idleMinutesProblem, perProjectProblem } from '../bounds'
import { usePress } from './usePress'

const toNumber = (v: string): number => (v.trim() === '' ? NaN : Number(v))

function NumberField({ label, hint, value, error, onChange }: { label: string; hint: string; value: string; error?: string; onChange: (v: string) => void }) {
  const id = useId()
  return (
    <div className="max-w-72">
      <FormField label={label} htmlFor={id} hint={hint} error={error}>
        <div className="w-28"><Input id={id} inputMode="numeric" value={value} aria-invalid={!!error} onChange={e => onChange(e.target.value)} /></div>
      </FormField>
    </div>
  )
}

const SIZES: { gb: ComputerMemoryGb; hint: string }[] = [
  { gb: 4, hint: '2 processors. Enough for most apps.' },
  { gb: 12, hint: '4 processors. For large builds. Needs a machine with about 24 GB.' },
]

function SizeField({ value, onChange }: { value: ComputerMemoryGb; onChange: (v: ComputerMemoryGb) => void }) {
  const name = useId()
  return (
    <fieldset>
      <legend className="mb-1 text-small text-text-muted">Size of each new one</legend>
      <div className="flex flex-wrap gap-3">
        {SIZES.map(({ gb, hint }) => (
          <label key={gb} className={`flex min-w-56 flex-1 cursor-pointer gap-2 rounded-lg border bg-card px-3 py-2 ${CARD_CLICKABLE} ${value === gb ? CARD_CHOSEN : ''}`}>
            <input type="radio" name={name} checked={value === gb} onChange={() => onChange(gb)} className="mt-1 accent-accent" />
            <span>
              <span className="block text-body font-medium text-text-primary">{gb} GB of memory</span>
              <span className="block text-small text-text-secondary">{hint}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="mt-1 text-small text-text-muted">Those that run now keep their size.</p>
    </fieldset>
  )
}

function ComputersSettings() {
  const query = useQuery(getComputerSettings)
  const { data } = query
  const read = useBackgroundRead(query, { what: 'The settings' })
  const saveSettings = useAction(updateComputerSettings)
  const { busy, press, failure } = usePress()
  const toast = useToast()
  const [tried, setTried] = useState(false)
  const [on, setOn] = useState(false)
  const [perProject, setPerProject] = useState('')
  const [idle, setIdle] = useState('')
  const [memoryGb, setMemoryGb] = useState<ComputerMemoryGb>(4)

  useEffect(() => {
    if (!data) return
    setOn(data.on)
    setPerProject(String(data.perProject))
    setIdle(String(data.idleMinutes))
    setMemoryGb(data.memoryGb)
  }, [data])

  const wrong = { perProject: perProjectProblem(toNumber(perProject)), idle: idleMinutesProblem(toNumber(idle)) }
  const save = (e: React.FormEvent) => {
    e.preventDefault()
    setTried(true)
    if (wrong.perProject || wrong.idle) return
    void press('The settings were not saved', () => saveSettings({ on, memoryGb, perProject: toNumber(perProject), idleMinutes: toNumber(idle) })).then(ok => { if (ok) toast('Settings saved') })
  }

  return (
    <div className={CARD}>
      <CardHeading title="Computers for projects">
        They run on a site's Linux machines with hardware virtualisation, after agents' runs. Whether an agent may start one is its permission for that tool, which asks unless you change it.
      </CardHeading>
      {!data ? (
        read.failedWithoutData ? read.nudge : <p className="text-body text-text-muted">Loading…</p>
      ) : (
        <form onSubmit={save} className="space-y-4">
          <div className="flex items-center gap-3">
            <Switch on={on} onChange={setOn} label="Projects may have Computers" />
            <span className="text-body text-text-primary">Projects may have Computers</span>
          </div>
          {data.on && !on && <p className="text-small text-text-secondary">Those that run now go on until they are released. No new one starts.</p>}
          <SizeField value={memoryGb} onChange={setMemoryGb} />
          <div className="flex flex-wrap gap-6">
            <NumberField label="At once in a project" hint="From 1 to 20. Everyone in a project shares them." value={perProject} error={(tried && wrong.perProject) || undefined} onChange={setPerProject} />
            <NumberField label="Release when unused for (minutes)" hint="From 15 to 10080, a week. Its work is pushed first." value={idle} error={(tried && wrong.idle) || undefined} onChange={setIdle} />
          </div>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
          {failure}
          {read.nudge}
        </form>
      )}
    </div>
  )
}

/** Organisation › Settings › Computers (screens A). */
export function ComputersSettingsPage() {
  return (
    <OrgAdminPage area="settings" title="Computers">
      <OrgAdminHeading title="Computers">Isolated machines where agents build, run and test your projects' apps.</OrgAdminHeading>
      <ComputersSettings />
    </OrgAdminPage>
  )
}
