import { useCallback, useEffect, useRef, useState } from 'react'
import { openArtefact } from 'wasp/client/operations'
import { changedDataFiles } from '@agenthix/core'
import { retryRead } from '@agenthix/ui/attention'
import type { ArtefactOpenAnswer } from '../tickets'
import type { FramedArtefact } from '../rows'

/** `redraw`: the page stays open as it was when `openedAt` was the version, and is handed these files (core's `pageChange.ts`). */
type Redraw = { openedAt: string | null; changed: readonly string[] }
type Opened = { key: string; what: string; answer?: ArtefactOpenAnswer; view?: FramedArtefact; redraw?: Redraw; error?: Error }
export type OpenAsk = (args: { artefactId: string; path?: string; purpose: 'preview' | 'download' }) => Promise<ArtefactOpenAnswer>

/** What an open page is handed instead of being loaded again: all that changed since it was opened, while only data did. */
export function redrawOf(before: Pick<Opened, 'answer' | 'view' | 'redraw'>, answer: ArtefactOpenAnswer, view: FramedArtefact | undefined): Redraw | undefined {
  const was = before.view
  if (before.answer?.state !== 'ready' || answer.state !== 'ready' || !was?.hashes || !view?.hashes || !/\.html?$/i.test(answer.path)) return undefined
  const changed = changedDataFiles({ entry: was.entry, hashes: was.hashes }, { entry: view.entry, hashes: view.hashes })
  return changed ? { openedAt: before.redraw?.openedAt ?? was.updatedAt, changed: [...new Set([...before.redraw?.changed ?? [], ...changed])] } : undefined
}

const askConversations: OpenAsk = args => openArtefact(args) as Promise<ArtefactOpenAnswer>

/**
 * The ticket for what the view shows (artefacts spec section 5): asked for once per artefact, file and publish, again
 * on Try again. A publish asks again, and the view keeps what it shows until the new answer is ready, so it never shows
 * a mixture of old and new files. A thrown ask is retried quietly before it is said. It is not renewed on a timer: a
 * page loaded under its ticket keeps running, and a renewal would reload it under the person. `ask`: a conversation's
 * artefact unless said, or a place's own.
 */
export function useArtefactOpen(view: FramedArtefact | null, path: string | undefined, ask: OpenAsk = askConversations) {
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
    retryRead(() => ask({ artefactId, ...(path ? { path } : {}), purpose: 'preview' })).then(
      answer => { if (current) setOpened(o => ({ key, what, answer, view: latest.current ?? undefined, redraw: o.what === what ? redrawOf(o, answer, latest.current ?? undefined) : undefined })) },
      (error: unknown) => {
        if (current) setOpened(o => ({ key, what, answer: o.what === what ? o.answer : undefined, view: o.what === what ? o.view : undefined, redraw: o.what === what ? o.redraw : undefined, error: error instanceof Error ? error : new Error("HQ couldn't open this artefact.") }))
      },
    )
    return () => { current = false }
  }, [key, round])

  const reopen = useCallback(() => {
    setOpened(o => ({ key: o.key, what: o.what, answer: o.answer, view: o.view, redraw: o.redraw }))
    setRound(r => r + 1)
  }, [])

  // The last answer stays until the new one arrives: a publish switches only when its set is ready.
  const fresh = opened.key === key
  const same = opened.what === what
  /** `shownView`: the record as it was when the answer shown was asked for, so its facts and its files agree. */
  return { answer: same ? opened.answer : undefined, shownView: same ? opened.view : undefined, redraw: same ? opened.redraw : undefined, error: fresh ? opened.error : undefined, settled: fresh, reopen }
}

/**
 * Asks again when an artefact is deleted or restored: what it is now decides what the view shows. Only a change from one
 * known state to another, since the record's first arrival opens it once, through its own ask.
 */
export function useReopenOnChange(state: string | undefined, reopen: () => void) {
  const known = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!state) return
    const before = known.current
    known.current = state
    if (before && before !== state) reopen()
  }, [state, reopen])
}
