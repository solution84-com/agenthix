import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { toast } from '@agenthix/ui/attention'
import { Button, COPY_FAILED_WORDS, copyText, FIELD } from '@agenthix/ui/primitives'
import { useAttention } from '../components/AttentionDialog'

interface Kept { label: string; words: string }

/** `gone`: the page is, so what its boxes held stays though they have left it. */
interface Store { words: Map<string, Kept>; gone: boolean }

const KeptContext = createContext<Store | null>(null)

/**
 * Around a page about one thing, such as a task: what is being written on it is known here, so when someone else
 * deletes the thing, or takes it out of sight, the page that takes its place still has the words (`KeptWords`).
 */
export function WordsKept({ children }: { children: ReactNode }) {
  const kept = useRef<Store>({ words: new Map(), gone: false })
  return <KeptContext.Provider value={kept.current}>{children}</KeptContext.Provider>
}

/**
 * Says what a box holds that isn't saved, or null once it holds nothing. A box that closes by itself takes its words
 * with it; one that goes because the page did leaves them. `id`: which box, the same each time it is drawn.
 */
export function useKeepWords(id: string, label: string, words: string | null): void {
  const kept = useContext(KeptContext)
  useEffect(() => {
    if (words?.trim()) kept?.words.set(id, { label, words })
    else kept?.words.delete(id)
  }, [kept, id, label, words])
  useEffect(() => () => { if (kept && !kept.gone) kept.words.delete(id) }, [kept, id])
}

/** What was being written on a page that is gone, to copy; nothing where nothing was. */
export function KeptWords() {
  const kept = useContext(KeptContext)
  const attention = useAttention()
  // Before the boxes that left with the page are cleaned up.
  useLayoutEffect(() => {
    if (!kept) return
    kept.gone = true
    return () => { kept.gone = false }
  }, [kept])
  const copy = useCallback(async (words: string) => {
    if (await copyText(words)) toast('Copied')
    else attention.show({ text: COPY_FAILED_WORDS })
  }, [attention])
  if (!kept?.words.size) return null
  return (
    <section aria-label="What you were writing" className="mx-auto max-w-xl space-y-4 px-4 pb-16">
      <h3 className="text-body font-medium text-text-primary">What you were writing here wasn’t saved</h3>
      {[...kept.words].map(([id, { label, words }]) => (
        <div key={id} className="space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-small font-medium text-text-secondary">{label}</span>
            <Button variant="secondary" size="sm" className="max-sm:min-h-11" aria-label={`Copy: ${label}`} onClick={() => void copy(words)}>Copy</Button>
          </div>
          <textarea readOnly aria-label={label} value={words} rows={Math.min(10, words.split('\n').length + 1)} className={`block w-full resize-none rounded-lg px-3 py-2 text-small ${FIELD}`} />
        </div>
      ))}
      {attention.dialog}
    </section>
  )
}
