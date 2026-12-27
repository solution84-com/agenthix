import { useState } from 'react'
import { toast } from '@agenthix/ui/attention'
import { Button } from '@agenthix/ui/primitives'
import { useDemo } from '../../demo/useDemo'
import { turnNoticesOff, turnNoticesOn } from '../../notifications/browserNotices'
import { useNoticesState } from '../../notifications/useBrowserNotices'
import { useAttention } from '../../shared/components/AttentionDialog'
import { keepFocus } from '../../shared/keepFocus'

/** Asked once in each browser (N4): whether it may tell the person of a new question. Settings turns it on or off later. */
export function AskForNotices() {
  const state = useNoticesState()
  const demo = useDemo().on
  const [asking, setAsking] = useState(false)
  const attention = useAttention()
  // The dialog outlives the card, which goes once it was asked.
  if (state !== 'unasked' || demo) return attention.dialog
  const turnOn = () => {
    keepFocus()
    setAsking(true)
    void turnNoticesOn().then(now => {
      if (now === 'on') toast('Notices are on. Settings turns them off.')
      else attention.show(now === 'blocked'
        ? { title: 'This browser blocks notices from HQ', text: 'Allow notifications for this site in the browser’s own settings, then turn them on in Settings, under Browser notices.' }
        : { title: 'Notices are not on', text: 'The browser’s question was closed without an answer. You can turn them on in Settings, under Browser notices.' })
    }).finally(() => setAsking(false))
  }
  const notNow = () => { keepFocus(); turnNoticesOff() }
  return (
    <section aria-label="Browser notices" className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-border bg-card px-4 py-3">
      <p className="min-w-0 flex-1 basis-60 text-small text-text-secondary">
        <span className="block text-body text-text-primary">Tell you when an agent asks you something?</span>
        This browser shows a notice while HQ is open in a tab.
      </p>
      <span className="flex gap-2">
        <Button size="sm" className="max-sm:min-h-11" disabled={asking} onClick={turnOn}>Turn on</Button>
        <Button size="sm" variant="secondary" className="max-sm:min-h-11" disabled={asking} onClick={notNow}>Not now</Button>
      </span>
    </section>
  )
}
