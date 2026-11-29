import { useState } from 'react'
import { useQuery, getFilesNotice, dismissFilesNotice } from 'wasp/client/operations'
import { BUTTON_SECONDARY, FOCUS_RING } from '@agenthix/ui/primitives'

/**
 * The one-time notice in a project conversation's tray (collaboration, section 2, *How a person is told*): the first
 * time the person adds a file, what stays in the conversation and what a copy into the project shares, with *Got it*.
 * Asked only once a file is in the tray; hq says whether it concerns this person, and keeps *Got it* per person per
 * project. A read that fails shows nothing (the notice is not the person's work); *Got it* that fails hides it here
 * and is asked again next time.
 */
export function FilesNoticeTray({ conversationId, hasFiles }: { conversationId: string; hasFiles: boolean }) {
  const { data } = useQuery(getFilesNotice, { conversationId }, { enabled: hasFiles })
  const [gotIt, setGotIt] = useState(false)
  if (!hasFiles || gotIt || !data?.show || !data.text) return null
  const dismiss = () => {
    setGotIt(true)
    void dismissFilesNotice({ conversationId }).catch(() => undefined)
  }
  return (
    <div data-testid="files-notice" role="status" className="mx-1 mb-1 flex flex-wrap items-start gap-2 rounded-lg bg-surface-2 px-3 py-2 text-small text-text-secondary">
      <p className="min-w-0 flex-1">{data.text}</p>
      <button type="button" onClick={dismiss} className={`shrink-0 rounded-md px-2 py-0.5 text-small font-medium ${BUTTON_SECONDARY} ${FOCUS_RING}`}>Got it</button>
    </div>
  )
}
