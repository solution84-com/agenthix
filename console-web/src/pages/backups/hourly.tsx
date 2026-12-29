/**
 * The hourly backups of a site of several machines (board E of its machines): how its first machine's figures turn into
 * words. The nightly ones, and a site of one machine, are in words.ts.
 */
import { BRANDING } from '@agenthix/core'
import { StatePill, type PillTone } from '@agenthix/ui/primitives'
import { FactCard, KeyValueRow, Say } from '../../components'
import type { FleetHost } from '../dashboard/types'
import { whenIs } from '../dashboard/words'

export const recoveryKeyCommand = `${BRANDING.cliCommand} backup recovery-key`

const hourlyOf = (h: FleetHost) => h.figures?.backups.hourly ?? null

/** Whether a copy that a person can open outlasts the machine. */
export function keptElsewhere(h: FleetHost): boolean {
  const hourly = hourlyOf(h)
  return h.figures?.backups.locationSet === true || (!!hourly?.keyMade && !!hourly.machines[0]?.at)
}

export type HourlyWords = {
  last: string
  next: string
  kept: string
  pill: { label: string; tone: PillTone } | null
  problems: string[]
  /** What is lost with the machine until its admin runs `recoveryKeyCommand`. */
  noKey: string | null
}

/** Null where backups are nightly only. `members`: the site's other machines, whose names it says. */
export function hourlyWords(h: FleetHost, members: readonly FleetHost[], now: Date): HourlyWords | null {
  const hourly = hourlyOf(h)
  if (!hourly) return null
  const name = (machine: string, i: number) => (i === 0 ? h.machineName : members.find(m => m.node === machine)?.machineName ?? machine)
  const waiting = hourly.machines.filter(m => !m.at).length
  const oldest = hourly.machines.flatMap(m => (m.at ? [m.at] : [])).sort()[0]
  const problems = hourly.machines.flatMap((m, i) => (m.problem ? [`The last one of ${name(m.machine, i)} did not complete: ${m.problem.replace(/\.$/, '')}.`] : []))
  const next = new Date(now)
  next.setMinutes(60, 0, 0)
  return {
    last: !oldest ? 'none yet, the first within the hour' : waiting ? `${whenIs(oldest, now)} · ${waiting} of ${hourly.machines.length} machines have none yet` : `${whenIs(oldest, now)} · all ${hourly.machines.length} machines`,
    next: whenIs(next.toISOString(), now),
    kept: "each machine's on another machine of this site",
    pill: problems.length ? { label: 'Last hour incomplete', tone: 'warning' } : null,
    problems,
    noKey: hourly.keyMade ? null : `If ${h.machineName} is lost, nobody can open the copy of its own data: it has no recovery key. Its machine admin makes one with`,
  }
}

export function HourlyRows({ words }: { words: HourlyWords }) {
  return (
    <>
      <KeyValueRow label="Every hour">{words.last}</KeyValueRow>
      <KeyValueRow label="Next">{words.next}</KeyValueRow>
      <KeyValueRow label="Kept">{words.kept}</KeyValueRow>
      {words.problems.map(p => <Say key={p} warn>{p}</Say>)}
      {words.noKey && <Say warn>{words.noKey} <code className="font-mono">{recoveryKeyCommand}</code>.</Say>}
    </>
  )
}

/** On the site's backups page, beside its nights. */
export function HourlyCard({ words }: { words: HourlyWords }) {
  return (
    <FactCard title="Hourly backups" aside={words.pill ? <StatePill tone={words.pill.tone}>{words.pill.label}</StatePill> : undefined}>
      <HourlyRows words={words} />
    </FactCard>
  )
}
