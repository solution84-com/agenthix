import type { FleetHost } from '../dashboard/types'
import { unconfirmedSince, whenIs } from '../dashboard/words'

type Leaving = NonNullable<FleetHost['leaving']>
const SHOWN = 10
const AT_WORK = {
  run: 'An agent is at work on it, and has', workflow: 'A workflow runs on it, and has', preview: 'Its live preview is open, and has', branch: 'The files of its last run are on their way back, and have',
}
const projects = (n: number) => `${n} project${n === 1 ? '' : 's'}`

function nowWords({ locked, waitsFor }: NonNullable<Leaving['moving']>, now: Date): string {
  if (locked) return `Locked since ${whenIs(locked.at, now).replace(/^today /, '')}. ${locked.for === 'backup' ? 'It is backed up now.' : 'Backed up. Now copying what changed.'}`
  return waitsFor ? `Not locked yet. ${AT_WORK[waitsFor]} ten minutes at most to finish.` : 'It is moving now.'
}

/** Each project that moves off a machine that leaves its site: moved, moving, or waiting for its turn. */
export function ProjectsMoving({ host, now }: { host: FleetHost; now: Date }) {
  const { leaving } = host
  if (!leaving?.its?.length || leaving.problem || leaving.answered === false || unconfirmedSince(host, now)) return null
  const { its, moving } = leaving
  const moved = its.filter(p => p.moved)
  const at = its.find(p => !p.moved && p.id === moving?.id)
  const waiting = its.filter(p => !p.moved && p !== at)
  const many = its.length > SHOWN
  const row = (id: string, name: string | null, says: string) => (
    <li key={id} className="border-t border-border-subtle px-3 py-2 first:border-t-0">
      <b className="font-semibold">{name ?? 'A project that HQ did not name'}</b>
      <span className="block text-text-secondary">{says}</span>
    </li>
  )
  return (
    <ul aria-label={`Projects that move off ${host.machineName}`} className="mb-4 rounded-xl border border-border bg-card text-small text-text-primary">
      {many && moved.length > 0 ? row('moved', projects(moved.length), 'Moved, checked and unlocked.')
        : moved.map(p => row(p.id, p.name, `Moved${p.to ? ` to ${p.to}` : ''}, checked and unlocked.`))}
      {at && moving && row(at.id, at.name, nowWords(moving, now))}
      {waiting.slice(0, many ? SHOWN : waiting.length).map(p => row(p.id, p.name, 'Not locked yet. It waits for its turn.'))}
      {many && waiting.length > SHOWN && row('more', `${projects(waiting.length - SHOWN)} more`, 'Not locked yet.')}
    </ul>
  )
}
