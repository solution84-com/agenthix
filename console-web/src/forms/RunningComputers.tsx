import { useEffect, useState, type ReactNode } from 'react'
import type { HostResult, LoseComputers, RunningComputer } from '@agenthix/core'
import type { Refusal } from '@agenthix/ui/primitives'
import { apiRead } from '../api/quietRead'

type Read = { computers: RunningComputer[] | null } | 'failed' | null

const RELEASE = 'To save it, release it in HQ first: open its project, choose Computers, then Release.'
const RELEASE_EACH = 'To save it, release each in HQ first: open its project, choose Computers, then Release.'

const WORDS = {
  erase: { does: 'erase', ends: 'with the erase', later: 'the erase does not happen', accept: 'Erase all the same, and lose that work' },
  move: { does: 'move', ends: 'with the move, which takes no Computer along', later: 'the move does not happen', accept: 'Move all the same, and lose that work' },
} as const

/** `null`: the machine's host service is older than this question; it has no Computers to lose. */
async function readComputers(fingerprint: string, signal: AbortSignal): Promise<Read> {
  type Answer = { command: { state: string; result: HostResult | null } }
  const { command } = await apiRead<Answer>(`/hosts/${fingerprint}/computers`, signal)
  const r = command.result
  if (r?.ok && r.op === 'computers.read') return r.result as { computers: RunningComputer[] | null }
  return r && !r.ok && r.refusal.code === 'unknown_operation' ? null : 'failed'
}

/**
 * The Computers an erase or a move of a site would end, asked of its machine: which projects they are for, how to
 * save their work, and a box to go on and lose it. Until it is ticked the button is refused. The machine looks again
 * by itself, so a read that fails keeps nobody from going on. `later`: at a set time nothing is given up ahead.
 */
export function useRunningComputers({ fingerprint, does, later, refused }: {
  /** The site's machine; null: nothing to ask. */
  fingerprint: string | null
  does: keyof typeof WORDS
  later: boolean
  /** The machine just refused: one may have started since, so it is asked again. */
  refused: boolean
}): { view: ReactNode; refusal?: Refusal; lose: { loseComputers?: LoseComputers } } {
  const [read, setRead] = useState<Read>(null)
  const [accepted, setAccepted] = useState(false)
  useEffect(() => {
    if (!fingerprint) return setRead(null)
    const ended = new AbortController()
    readComputers(fingerprint, ended.signal).catch((): Read => 'failed').then(now => {
      if (ended.signal.aborted) return
      setRead((before) => {
        // Accepted for those it named then, not for one that began since.
        if (JSON.stringify(before) !== JSON.stringify(now)) setAccepted(false)
        return now
      })
    })
    return () => ended.abort()
  }, [fingerprint, refused])

  const words = WORDS[does]
  if (!read) return { view: null, lose: {} }
  if (read === 'failed') {
    return { view: <p className="mb-3 text-small text-text-secondary">Whether a Computer runs there could not be read. If one does, {words.later}, and you are told.</p>, lose: {} }
  }
  const { computers } = read
  if (computers && !computers.length) return { view: null, lose: {} }
  const one = computers?.length === 1
  const view = (
    <section aria-label="Computers running there" className="mb-3 rounded-xl border border-border bg-card px-4 py-3 text-small text-text-primary">
      {computers ? (
        <>
          <p className="font-semibold">{one ? 'A Computer runs there:' : `${computers.length} Computers run there:`}</p>
          <ul className="my-1 list-disc pl-5">
            {computers.map(c => <li key={c.id} className="break-words">{c.project ?? 'One whose project is not known'}</li>)}
          </ul>
        </>
      ) : <p className="font-semibold">Whether a Computer runs there can't be told.</p>}
      <p>What {!computers ? 'one' : one ? 'it' : 'they'} {!computers || one ? 'has' : 'have'} not saved is lost {words.ends}. {!computers || one ? RELEASE : RELEASE_EACH}</p>
      {later ? (
        <p className="mt-1.5 text-text-secondary">If one runs at that time, {words.later}, and Maintenance says why.</p>
      ) : (
        <label className="mt-2 flex items-start gap-2">
          <input type="checkbox" className="mt-0.5" checked={accepted} onChange={e => setAccepted(e.target.checked)} />
          <span>{words.accept}</span>
        </label>
      )}
    </section>
  )
  if (later) return { view, lose: {} }
  if (accepted) return { view, lose: { loseComputers: computers ? computers.map(c => c.id) : 'untold' } }
  return {
    view, lose: {},
    refusal: {
      reason: computers ? `${one ? 'A Computer runs' : 'Computers run'} there. Release ${one ? 'it' : 'them'} first, or tick the box to lose what is not saved.` : "Whether a Computer runs there can't be told. Tick the box to go on all the same.",
    },
  }
}
