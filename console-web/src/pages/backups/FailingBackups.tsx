import { useCallback, useEffect, useState } from 'react'
import type { FailingBackup } from '@agenthix/core'
import { useBackgroundRead } from '@agenthix/ui/attention'
import { apiRead, backgroundQuery, becauseOf } from '../../api/quietRead'
import type { FleetHost } from '../dashboard/types'
import { REFRESH_MS } from '../dashboard/useFleet'
import { whenIs } from '../dashboard/words'
import { lockOf } from '../site/locked'
import { someNotBackedUp } from './failing'

type Failing = Omit<FailingBackup, 'project'> & { id: string; name: string }
const ended = (s: string) => s.trim().replace(/\.*$/, '.')

function failingWords({ name, since, lastGoodAt, why, file }: Failing, now: Date): { title: string; text: string } {
  return {
    title: lastGoodAt ? `${name} has had no backup since ${whenIs(lastGoodAt, now)}.` : `${name} has no backup yet. Each try has failed since ${whenIs(since, now)}.`,
    text: file ? `This file can't be read: ${file}. Fix its permissions or delete it.` : ended(why).replace(/^./, c => c.toUpperCase()),
  }
}

/** The projects of a site whose backups keep failing, by name and with the file: read while the page is open, since neither reaches the figures. */
export function FailingBackups({ host, now }: { host: FleetHost; now: Date }) {
  const asks = host.online && !host.memberOf && someNotBackedUp(host) && !lockOf(host)
  const [read, setRead] = useState<{ failing?: Failing[]; at: Date | null; error: unknown }>({ at: null, error: null })
  const refetch = useCallback(() => {
    apiRead<{ failing: Failing[] }>(`/hosts/${host.fingerprint}/failing-backups`)
      .then(({ failing }) => setRead({ failing, at: new Date(), error: null }))
      .catch((error: unknown) => setRead(before => ({ ...before, error })))
  }, [host.fingerprint])
  useEffect(() => { if (asks) refetch() }, [asks, refetch, host.figuresAt])
  const said = useBackgroundRead(backgroundQuery({ data: read.failing, error: read.error, readAt: read.at, refetch }), {
    what: 'Which projects are not backed up', pollMs: 4 * REFRESH_MS, because: becauseOf,
  })
  if (!asks) return null
  if (said.failedWithoutData) return <div className="mb-4">{said.nudge}</div>
  if (!read.failing?.length) return null
  return (
    <section aria-label="Projects that are not backed up" className="mb-4 rounded-2xl border border-border px-4 py-3.5 text-small text-text-primary">
      <ul className="flex flex-col gap-2">
        {read.failing.map((f) => {
          const { title, text } = failingWords(f, now)
          return <li key={f.id}><b className="font-semibold">{title}</b><span className="block break-words text-text-secondary">{text}</span></li>
        })}
      </ul>
      <p className="mt-2 text-text-secondary">The site tries again every ten minutes{read.failing.some(f => f.lastGoodAt) && `, and keeps the earlier backups${read.failing.every(f => f.lastGoodAt) ? '' : ' of those that have any'}`}. Until it works, {read.failing.length === 1 ? "this project can't" : "these projects can't"} move to another machine.</p>
      {said.nudge}
    </section>
  )
}
