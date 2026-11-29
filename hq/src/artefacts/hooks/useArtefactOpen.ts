import { useCallback, useEffect, useRef, useState } from 'react'
import { openArtefact } from 'wasp/client/operations'
import { retryRead } from '@agenthix/ui/attention'
import type { ArtefactOpenAnswer } from '../tickets'
import type { ArtefactView } from '../rows'

type Opened = { key: string; what: string; answer?: ArtefactOpenAnswer; view?: ArtefactView; error?: Error }

/**
 * The ticket for what the view shows (artefacts spec section 5): asked for once per artefact, file and publish, again
 * on Try again. A publish asks again, and the view keeps what it shows until the new answer is ready, so it never shows
 * a mixture of old and new files. A thrown ask is retried quietly before it is said. It is not renewed on a timer: a
 * page loaded under its ticket keeps running, and a renewal would reload it under the person.
 */
export function useArtefactOpen(view: ArtefactView | null, path: string | undefined) {
  const artefactId = view?.id ?? null
  const version = view?.updatedAt ?? null
  const latest = useRef(view)
  latest.current = view
  const what = artefactId ? `${artefactId}|${path ?? ''}` : ''
  const key = `${what}|${version ?? ''}`
  const [round, setRound] = useState(0)
  const [opened, setOpened] = useState<Opened>({ key: '', what: '' })

  useEffect(() => {
    if (!artefactId) return
    let current = true
    retryRead(() => openArtefact({ artefactId, ...(path ? { path } : {}), purpose: 'preview' }) as Promise<ArtefactOpenAnswer>).then(
      answer => { if (current) setOpened({ key, what, answer, view: latest.current ?? undefined }) },
      (error: unknown) => {
        if (current) setOpened(o => ({ key, what, answer: o.what === what ? o.answer : undefined, view: o.what === what ? o.view : undefined, error: error instanceof Error ? error : new Error("HQ couldn't open this artefact.") }))
      },
    )
    return () => { current = false }
  }, [key, round])

  const reopen = useCallback(() => {
    setOpened(o => ({ key: o.key, what: o.what, answer: o.answer, view: o.view }))
    setRound(r => r + 1)
  }, [])

  // The last answer stays until the new one arrives: a publish switches only when its set is ready.
  const fresh = opened.key === key
  const same = opened.what === what
  /** `shownView`: the record as it was when the answer shown was asked for, so its facts and its files agree. */
  return { answer: same ? opened.answer : undefined, shownView: same ? opened.view : undefined, error: fresh ? opened.error : undefined, settled: fresh, reopen }
}
