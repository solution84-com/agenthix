import { useState } from 'react'
import { Button, StatePill, Switch, useAttention } from '@agenthix/ui/primitives'
import { api } from '../../api/client'
import { pressFailure } from '../../api/pressFailure'
import { HowThisWorks } from '../../components'
import { Link, navigate } from '../../router'
import { sitePath } from '../../shell/menu'
import type { FleetHost } from '../dashboard/types'
import { describeHost } from '../dashboard/words'
import { lockOf, lockRefusal } from './locked'
import { NoComputers } from './NoComputers'
import { computersSwitch, computersWords, machineKind, roomWords } from './words'

const HEAD = ['Machine', 'Health', 'Room', 'Computers'] as const
const cell = 'px-3 py-2 align-top'

/** *Machines* (board B): every machine of the site, its first one first, and the way to add another. */
export function MachinesSection({ host, members, now, onChanged }: { host: FleetHost; members: FleetHost[]; now: Date; onChanged: () => void }) {
  const locked = lockRefusal(lockOf(host))
  const grows = host.figures?.machine.takesMachines === true
  return (
    <section aria-label="Machines" className="mb-4 rounded-2xl border border-border px-4 py-3.5">
      <div className="mb-2.5 flex flex-wrap items-baseline gap-2 text-small text-text-muted">
        <h2 className="rounded-md bg-chip px-2 py-0.5 text-micro font-semibold uppercase tracking-[.06em] text-text-secondary">Machines</h2>
        <span className="flex-1">what the site runs on</span>
        <HowThisWorks topic="add-a-site" section="add-a-machine-to-a-site" />
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full text-left text-small text-text-primary">
          <thead className="text-micro uppercase tracking-[.06em] text-text-muted">
            <tr>{HEAD.map(h => <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {[host, ...members].map(m => {
              const words = describeHost(m, now)
              return (
                <tr key={m.fingerprint} className="border-t border-border-subtle">
                  <th scope="row" className={`${cell} font-normal`}>
                    {m === host ? <b className="font-semibold">{m.machineName}</b>
                      : <Link to={sitePath(m.fingerprint)} className="font-semibold text-accent hover:underline">{m.machineName}</Link>}
                    {m.figures && <span className="block text-text-secondary">{machineKind(m.figures)}</span>}
                  </th>
                  <td className={cell}><StatePill tone={words.tone}>{words.label}</StatePill></td>
                  <td className={`${cell} min-w-56 text-text-secondary`}>{m.figures ? roomWords(m.figures) : 'No figures yet'}</td>
                  <td className={`${cell} text-text-secondary`}><Computers first={host} machine={m} onSwitched={onChanged} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <NoComputers host={host} members={members} />
      {grows ? (
        <div className="mt-3"><Button variant="secondary" refusal={locked} onClick={() => navigate(`${sitePath(host.fingerprint)}/add-machine`)}>Add a machine to this site…</Button></div>
      ) : host.figures && !host.figures.machine.dockersOwn && (
        <p className="mt-2.5 text-small text-text-secondary">This site stays on one machine: only a site that runs in a cluster, on Linux, takes others.</p>
      )}
    </section>
  )
}

/** Whether it can run Computers, or why not; and, where it can, whether it may. */
function Computers({ first, machine, onSwitched }: { first: FleetHost; machine: FleetHost; onSwitched: () => void }) {
  const [asked, setAsked] = useState<boolean | null>(null)
  const attention = useAttention()
  const now = computersSwitch(first, machine)
  if (!now) return computersWords(machine.figures)
  const set = (on: boolean) => {
    setAsked(on)
    api(`/hosts/${first.fingerprint}/computers`, { method: 'POST', body: { node: now.node, on, ...(machine.membershipId ? { membershipId: machine.membershipId } : {}) } })
      .then(onSwitched)
      .catch((err: unknown) => attention.show(pressFailure(`Computers are still ${on ? 'off' : 'on'} for ${machine.machineName}`, err, () => set(on), {
        title: `It is not known whether Computers are ${on ? 'on' : 'off'} for ${machine.machineName}`, text: 'Try again to be sure.',
      })))
      .finally(() => setAsked(null))
  }
  const on = asked ?? now.on
  return (
    <>
    <span className="inline-flex items-center gap-2">
      <Switch on={on} onChange={set} disabled={asked !== null} refusal={lockRefusal(lockOf(first))} label={`Computers on ${machine.machineName}`} />
      {on ? 'On' : 'Off'}
      {attention.dialog}
    </span>
    {now.slow && <span className="mt-1 block text-small">Slow here: this machine is itself a virtual machine.</span>}
    </>
  )
}
