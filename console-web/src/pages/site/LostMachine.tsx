import { useCallback, useEffect, useRef, useState } from 'react'
import type { LostProject } from '@agenthix/core'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { Button, ConfirmDialog, FormField, Input, useAttention, type Refusal } from '@agenthix/ui/primitives'
import { Say } from '../../components'
import { api, ApiError } from '../../api/client'
import { pressFailure } from '../../api/pressFailure'
import { apiRead, backgroundQuery, becauseOf } from '../../api/quietRead'
import type { FleetHost } from '../dashboard/types'
import { whenIs } from '../dashboard/words'

export type LostView = {
  answers: boolean
  since: string | null
  /** The machine with the most space for them; null when none has enough. */
  to: string | null
  projects: (LostProject & { name: string | null })[]
}

const LOOK_MS = 15_000
const LOOK_RESTORING_MS = 3_000
const count = (n: number) => `${n} ${n === 1 ? 'project' : 'projects'}`
const cell = 'px-3 py-2 align-top'

/**
 * A machine of a site that stopped answering (board E): the projects whose files are on it, each with its last hourly
 * backup, and bringing them back on another of the site's machines, all or one by one. Nothing while it answers the
 * site, or was home to none.
 */
export function LostMachine({ host, now, refusal }: { host: FleetHost; now: Date; refusal?: Refusal }) {
  const [held, setHeld] = useState<{ lost: LostView; readAt: Date } | null>(null)
  const [error, setError] = useState<unknown>(null)
  const [asking, setAsking] = useState<string[] | null>(null)
  const [giving, setGiving] = useState<{ id: string; name: string; outOfReach?: { at: string; on: string } } | null>(null)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const attention = useAttention()
  const { fingerprint, machineName } = host

  const took = (lost: LostView) => { setHeld({ lost, readAt: new Date() }); setError(null) }
  // One look at a time: a machine that doesn't answer is waited for longer than the next one is due.
  const out = useRef<object | null>(null)
  const look = useCallback((signal?: AbortSignal) => {
    if (out.current) return
    const mine = out.current = {}
    apiRead<LostView>(`/hosts/${fingerprint}/lost`, signal)
      .then((lost) => { if (!signal?.aborted) took(lost) })
      .catch((err: unknown) => { if (!signal?.aborted) setError(err) })
      .finally(() => { if (out.current === mine) out.current = null })
  }, [fingerprint])
  const restoring = held?.lost.projects.some(p => p.restoring) ?? false
  useEffect(() => {
    const ended = new AbortController()
    look(ended.signal)
    const timer = window.setInterval(() => look(ended.signal), restoring ? LOOK_RESTORING_MS : LOOK_MS)
    return () => { ended.abort(); out.current = null; window.clearInterval(timer) }
  }, [look, restoring])
  const read = useBackgroundRead(backgroundQuery({ data: held?.lost, error, readAt: held?.readAt ?? null, refetch: look }), {
    what: `What ${machineName} was home to`, pollMs: LOOK_MS, because: becauseOf,
  })

  const restore = (ids: string[]) => {
    setBusy(true)
    api<LostView>(`/hosts/${fingerprint}/restore-projects`, { method: 'POST', body: { projects: ids } })
      .then(took)
      .catch((err: unknown) => attention.show(pressFailure(err instanceof ApiError && err.code === 'busy' ? 'The projects could not be asked for now' : 'The projects were not restored', err, () => restore(ids), {
        title: 'It is not known whether the projects were restored', text: 'They may be on their way: the list here shows it once the site answers.',
      })))
      .finally(() => { setBusy(false); setAsking(null) })
  }

  const giveUp = (project: { id: string; name: string }) => {
    setBusy(true)
    api<LostView>(`/hosts/${fingerprint}/give-up-project`, { method: 'POST', body: { project: project.id, confirm: 'yes' } })
      .then(took)
      .catch((err: unknown) => attention.show(pressFailure(`The files of ${project.name} were not given up`, err, () => giveUp(project), {
        title: `It is not known whether the files of ${project.name} were given up`, text: 'The list here shows it once the site answers.',
      })))
      .finally(() => { setBusy(false); setGiving(null); setTyped('') })
  }

  if (read.failedWithoutData) return <div className="mb-4">{read.nudge}</div>
  if (!held || held.lost.answers || !held.lost.projects.length) return attention.dialog
  const { lost: { projects, since, to } } = held
  const can = projects.filter(p => p.backupAt && !p.restoring)
  const without = projects.length - projects.filter(p => p.backupAt).length
  const newer = (asking ?? []).flatMap(id => projects.find(p => p.id === id && p.outOfReach)?.outOfReach?.on ?? [])
  const one = asking?.length === 1 ? projects.find(p => p.id === asking[0]) : undefined
  const names = (asking ?? []).map(id => projects.find(p => p.id === id)?.name).filter(n => n != null)
  return (
    <section aria-label={`${machineName} is lost`} className="mb-4 rounded-2xl border border-border px-4 py-3.5">
      <p className="text-body text-text-primary">
        <b className="font-semibold">{machineName} hasn't answered{since ? ` since ${whenIs(since, now)}` : ''}.</b> It's home to {count(projects.length)}, which can't be used until it answers or they are restored.
      </p>
      {read.nudge && <div className="mt-1">{read.nudge}</div>}
      {waiting && !restoring ? (
        <div className="mt-2.5"><Button variant="secondary" onClick={() => setWaiting(false)}>Show its projects</Button></div>
      ) : (
        <>
          <div className="mt-2.5 overflow-x-auto rounded-xl border border-border bg-card">
            <table className="w-full text-left text-small text-text-primary">
              <thead className="text-micro uppercase tracking-[.06em] text-text-muted">
                <tr>{['Project', 'Last backup', ''].map(h => <th key={h} scope="col" className="px-3 py-2 font-semibold">{h || <span className="sr-only">Restore</span>}</th>)}</tr>
              </thead>
              <tbody>
                {projects.map(p => (
                  <tr key={p.id} className="border-t border-border-subtle">
                    <th scope="row" className={`${cell} font-medium`}>{p.name ?? `A project HQ did not name (${p.id})`}</th>
                    <td className={`${cell} text-text-secondary`}>
                      {p.backupAt ? whenIs(p.backupAt, now) : p.outOfReach ? `One of ${whenIs(p.outOfReach.at, now)} is on ${p.outOfReach.on}, which isn't answering` : 'None: it can only come back with the machine'}
                      {p.backupAt && p.outOfReach && <span className="block">A newer one, of {whenIs(p.outOfReach.at, now)}, is on {p.outOfReach.on}, which isn't answering</span>}
                      {p.from && <span className="block">Taken on {p.from}, before the project moved here</span>}
                      {p.problem && <span className="block text-text-primary">Not restored: {p.problem}</span>}
                    </td>
                    <td className={`${cell} text-right`}>
                      {p.restoring ? <span role="status" className="text-text-secondary">Restoring…</span>
                        : p.backupAt && to && projects.length > 1 && <Button variant="secondary" className="ml-auto" aria-label={`Restore ${p.name ?? p.id}`} disabled={busy || restoring} refusal={refusal} onClick={() => setAsking([p.id])}>Restore</Button>}
                      {!p.backupAt && <Button variant="secondary" className="ml-auto" aria-label={`Give up the files of ${p.name ?? p.id}`} disabled={busy || restoring} refusal={refusal} onClick={() => setGiving({ id: p.id, name: p.name ?? 'this project', outOfReach: p.outOfReach })}>Give up its files…</Button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!to ? <div className="mt-2.5"><Say warn>None of the site's other machines has the space for them. Free some space on one, or add a machine.</Say></div>
            : can.length > 0 && !restoring && <p className="mt-2.5 text-small text-text-secondary">They would be restored on <b className="font-semibold text-text-primary">{to}</b>, which has the most free disk. Work done after a project's last backup would be lost.{without > 0 && ` ${count(without)} can't be: no backup of ${without === 1 ? 'it' : 'them'} can be used.`}</p>}
          <div className="mt-2.5 flex flex-wrap gap-2">
            {to && can.length > 0 && <Button disabled={busy || restoring} refusal={refusal} onClick={() => setAsking(can.map(p => p.id))}>Restore {count(can.length)}</Button>}
            {!restoring && <Button variant="secondary" onClick={() => setWaiting(true)}>Wait for {machineName}</Button>}
          </div>
        </>
      )}
      <ConfirmDialog
        open={asking !== null} title={names.length === 1 ? `Restore ${names[0]} from ${newer.length ? 'an older' : 'its last'} backup?` : `Restore ${count(asking?.length ?? 0)} from ${newer.length ? 'the backups that can be read' : 'their last backup'}?`}
        confirmLabel={`Restore ${count(asking?.length ?? 0)}`} busy={busy} onConfirm={() => asking && restore(asking)} onCancel={() => setAsking(null)}
      >
        <p>Work done after {newer.length ? 'the backup that is used is lost.' : 'the last backup is lost, usually up to an hour of it.'}</p>
        {newer.length > 0 && <p className="mt-2">{asking?.length === 1 ? 'It has' : `${count(newer.length)} of them ${newer.length === 1 ? 'has' : 'have'}`} a newer backup{one?.outOfReach && `, of ${whenIs(one.outOfReach.at, now)},`} on {[...new Set(newer)].join(' and ')}, which isn't answering. {one?.backupAt ? `The one of ${whenIs(one.backupAt, now)} would be used` : 'An older one would be used'}, and more work lost. If that machine may be back, wait for it instead.</p>}
        <p className="mt-2">If {machineName} comes back, its own copy of {asking?.length === 1 ? 'the project' : 'these projects'} stays there as an older copy, and its page says where. If it may be back soon with its disk whole, wait for it instead.</p>
      </ConfirmDialog>
      <ConfirmDialog
        open={giving !== null} title={`Give up the files of ${giving?.name}?`} confirmLabel="Give up its files" destructive busy={busy}
        ready={typed.trim().toLowerCase() === 'yes'} onConfirm={() => giving && giveUp(giving)} onCancel={() => { setGiving(null); setTyped('') }}
      >
        <p>{giving?.outOfReach
          ? `Its only backup, of ${whenIs(giving.outOfReach.at, now)}, is on ${giving.outOfReach.on}, which isn't answering.${giving.outOfReach.on === machineName ? '' : ' If that machine may be back, wait for it instead: the project can be restored then.'}`
          : `No backup was taken of it, so its files are only on ${machineName}.`} It goes on without them: its tasks and conversations stay, and its files start empty.</p>
        <p className="mt-2">If {machineName} comes back, the files stay there as an older copy, and its page says where. If it may be back, wait for it instead.</p>
        <div className="mt-3"><FormField label="Type yes to go on" htmlFor="give-up-yes"><Input id="give-up-yes" value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" /></FormField></div>
      </ConfirmDialog>
      {attention.dialog}
    </section>
  )
}
