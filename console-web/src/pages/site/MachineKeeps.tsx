import { useEffect, useState } from 'react'
import { apiRead } from '../../api/quietRead'
import { whenIs } from '../dashboard/words'

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`

export type OlderCopy = { name: string | null; on: string | null; lastChanged: string | null; folder: string }
type OnIt = { projects: number; computers: number; older: OlderCopy[] }

/** What a site's further machine has, read once as its page opens; null until it is known, since the question before a removal reads it again. */
export function useMachineKeeps(fingerprint: string | null): OnIt | null {
  const [on, setOn] = useState<OnIt | null>(null)
  useEffect(() => {
    setOn(null)
    if (!fingerprint) return
    const ended = new AbortController()
    apiRead<{ count: number; computers?: unknown[]; older?: OlderCopy[] }>(`/hosts/${fingerprint}/projects-kept`, ended.signal)
      .then((kept) => { if (!ended.signal.aborted) setOn({ projects: kept.count, computers: kept.computers?.length ?? 0, older: kept.older ?? [] }) })
      .catch(() => undefined)
    return () => ended.abort()
  }, [fingerprint])
  return on
}

/** What it is home to (board B). */
export function MachineKeeps({ on }: { on: OnIt | null }) {
  if (!on) return null
  return <> It is home to {on.projects ? count(on.projects, 'project') : 'no project'}{on.computers > 0 && `, and runs ${count(on.computers, 'Computer')}`}.</>
}

/** Files that were on it when their project came to be kept elsewhere, as after a restore. They may be newer than the project's own. */
export function OlderCopies({ name, older, now }: { name: string; older: OlderCopy[]; now: Date }) {
  if (!older.length) return null
  const projects = new Set(older.map(c => c.name ?? c.folder)).size
  return (
    <section aria-label={`Older copies on ${name}`} className="mb-4 rounded-2xl border border-border px-4 py-3.5 text-body text-text-primary">
      <p><b className="font-semibold">{name} keeps an older copy of {count(projects, 'project')}.</b> Nothing deletes it. It may have work that the project's own files don't: the guide says how to copy files out.</p>
      <ul className="mt-2 space-y-2 text-small">
        {older.map(c => (
          <li key={c.folder}>
            <b className="font-semibold">{c.name ?? 'A project HQ did not name'}</b>
            <span className="block text-text-secondary">In use: {c.on ?? "another of the site's machines"}</span>
            <span className="block text-text-secondary">Older copy here{c.lastChanged && `, last changed ${whenIs(c.lastChanged, now)}`}: <code className="break-all">{c.folder}</code></span>
          </li>
        ))}
      </ul>
    </section>
  )
}
