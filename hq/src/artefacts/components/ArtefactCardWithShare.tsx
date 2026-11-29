import { Share } from 'lucide-react'
import { BUTTON_GHOST, FOCUS_RING } from '@agenthix/ui/primitives'
import type { ArtefactView } from '../rows'
import { mayShare } from '../shareWords'
import { ArtefactCard } from './ArtefactCard'

/**
 * An artefact's card in the thread, with *Share…* beside it for an artefact of a place's channel (mock-up 04: "Open
 * Share…"); the card stays one button, so Share… is its own, never inside it.
 */
export function ArtefactCardWithShare({ view, showing, onOpen, onShare }: {
  view: ArtefactView
  showing: boolean
  onOpen: () => void
  onShare: () => void
}) {
  const card = <ArtefactCard view={view} showing={showing} onOpen={onOpen} />
  if (!mayShare(view)) return card
  return (
    <div className="flex max-w-md items-center gap-1">
      <div className="min-w-0 flex-1">{card}</div>
      <button type="button" onClick={onShare} aria-label={`Share ${view.title}…`}
        className={`inline-flex h-8 shrink-0 items-center gap-1 rounded-lg px-2 text-small text-text-secondary hover:text-text-primary max-lg:h-11 ${BUTTON_GHOST} ${FOCUS_RING}`}>
        <Share size={14} aria-hidden />Share…
      </button>
    </div>
  )
}
