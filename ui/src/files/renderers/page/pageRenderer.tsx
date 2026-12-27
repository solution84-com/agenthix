/**
 * A page artefact (adr-0202; artefacts spec section 5). This viewer frames the platform's wrapper at the folder ticket's
 * own address on the files address (core's `pageServing.ts`), and the wrapper frames the agent's HTML, sandboxed with
 * scripts alone, from the same folder so its own files load beside it. hq's relay answers the page with the page policy
 * (requests only to its own address, no forms, no other frames) and the wrapper with a policy whose `frame-src` is the
 * folder alone, so the page cannot navigate itself anywhere else.
 *
 * A link reaches the person only through this viewer: a page asks with a `postMessage` from its own frame, and the
 * viewer decides by core's `decideLink`, reading whether a click came with it from the person's user activation.
 * hq's own address and the allow-list open in a new tab at once; anywhere else, or anything asked without a click,
 * opens only after the full address is shown and the person presses Open.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ARTEFACT_WRAPPER_ENTRY_PARAM, ARTEFACT_WRAPPER_FRAME_SANDBOX, decideLink, pageChangeMessage, pagePickingMessage, readPageLinkMessage, readPagePointingMessage,
} from '@agenthix/core'
import { ConfirmDialog } from '../../../primitives/ConfirmDialog'
import type { Renderer, RendererProps } from '../../renderer'
import { readPagePickMessage } from '../../comments/pagePick'
import { usePagePlaces } from './PagePins'
import { FramePinsOverlay } from '../../comments/FramePins'

export const PAGE_PREVIEW_LIMIT = 25 * 1024 * 1024

const FOLDER_LINK = /^\/t\/([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*)\/(.+)$/

/**
 * The wrapper's address for a page's entry link (`<files>/t/<ticket>/<entry>`): `<files>/t/<ticket>#entry=<entry>`, on
 * an http(s) files address that is not hq's own origin. Null for anything else.
 */
export function pageSource(link: string, hqOrigin: string | undefined = globalThis.location?.origin): URL | null {
  let url: URL
  try {
    url = new URL(link)
  } catch {
    return null
  }
  if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.search) return null
  const m = FOLDER_LINK.exec(url.pathname)
  if (!m) return null
  // The wrapper runs with its files origin: on hq's own origin it would be hq's page. Refused.
  if (hqOrigin && url.origin === hqOrigin) return null
  let entry: string
  try {
    entry = m[2].split('/').map(decodeURIComponent).join('/')
  } catch {
    return null
  }
  return new URL(`${url.origin}/t/${m[1]}#${ARTEFACT_WRAPPER_ENTRY_PARAM}=${encodeURIComponent(entry)}`)
}

function hasUserActivation(): boolean {
  const activation = (navigator as Navigator & { userActivation?: { isActive: boolean } }).userActivation
  return activation?.isActive ?? false
}

export function PageFrame({ facts, link, changed, report, comments, allowList, openTab = (href: string) => window.open(href, '_blank', 'noopener,noreferrer') }: RendererProps & {
  allowList?: readonly string[]
  openTab?: (href: string) => void
}) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [asking, setAsking] = useState<string | null>(null)
  const [pointing, setPointing] = useState<[number, number, number, number] | null>(null)
  const parsed = pageSource(link)
  const now = parsed?.href ?? null
  const origin = parsed?.origin ?? null
  // Handed what changed, the frame stays where it is and the page draws itself again (core's `pageChange.ts`). Before the
  // wrapper has loaded there is no page to hand it to: the frame goes to the new address, as for any other publish.
  const framed = useRef(now)
  const loaded = useRef<string | null>(null)
  const change = parsed && changed && now !== framed.current && framed.current !== null && loaded.current === framed.current
    ? pageChangeMessage(parsed.pathname, changed) : null
  if (!change) framed.current = now
  const src = framed.current
  const changeSaid = change && JSON.stringify(change)
  useEffect(() => {
    if (changeSaid && origin) frame.current?.contentWindow?.postMessage(JSON.parse(changeSaid), origin)
  }, [changeSaid, origin])

  useEffect(() => {
    if (!src) report({ state: 'failed', reason: 'unavailable' })
  }, [src, report])

  const picking = comments?.picking ?? false
  const onPick = useRef(comments?.onPick)
  onPick.current = comments?.onPick
  const pickingNow = useRef(picking)
  pickingNow.current = picking

  // In Comments mode only, the page's script is told whether ＋ Add is picking; what it proposes is taken only while it is.
  // Told again when the wrapper loads, since a message sent before then is lost; and told it stopped when Comments
  // mode closes, so a press in the page is the page's again.
  const inComments = !!comments
  const told = useRef(false)
  const tellPicking = useCallback(() => {
    if ((!inComments && !told.current) || !origin || !frame.current?.contentWindow) return
    told.current = inComments
    frame.current.contentWindow.postMessage(pagePickingMessage(inComments && pickingNow.current), origin)
  }, [inComments, origin])
  useEffect(() => { tellPicking() }, [tellPicking, picking])
  useEffect(() => {
    if (!picking) { setPointing(null); return }
    // A move hq's own page hears is outside the frame: the pointer has left the page, whatever the page says.
    const left = () => setPointing(null)
    window.addEventListener('pointermove', left)
    return () => window.removeEventListener('pointermove', left)
  }, [picking])
  const pins = usePagePlaces(frame, origin, comments)

  useEffect(() => {
    if (!origin) return
    const onMessage = (event: MessageEvent) => {
      // Only the wrapper's own window on the files address passes a page's link, or a pick, on.
      if (!frame.current || event.source !== frame.current.contentWindow || event.origin !== origin) return
      const part = readPagePickMessage(event.data)
      if (part) {
        if (pickingNow.current) onPick.current?.(part, 'page')
        return
      }
      // Where the pointer is, outlined by hq while picking: a rectangle alone, which can only misplace the outline.
      const pointed = readPagePointingMessage(event.data)
      if (pointed) {
        if (pickingNow.current) setPointing(pointed.rect)
        return
      }
      const href = readPageLinkMessage(event.data)
      if (href === null) return
      const decision = decideLink(href, { hqOrigin: window.location.origin, allowList, clicked: hasUserActivation() })
      if (decision.action === 'open') openTab(decision.href)
      else if (decision.action === 'confirm') setAsking(decision.href)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [origin, allowList, openTab])

  if (!src) return null
  return (
    <>
      <div className="relative h-full">
      <iframe
        ref={frame}
        title={facts.name}
        src={src}
        sandbox={ARTEFACT_WRAPPER_FRAME_SANDBOX}
        referrerPolicy="no-referrer"
        onLoad={() => { loaded.current = src; report({ state: 'ready' }); tellPicking(); pins.tell() }}
        className="block h-full min-h-[24rem] w-full rounded-md border border-border bg-surface-0"
      />
      {comments && <FramePinsOverlay comments={comments} places={pins.places} keys={pins.keys} picked={pins.picked} pointing={pointing} />}
      </div>
      <ConfirmDialog
        open={asking !== null}
        title="Leaving Agenthix"
        description={<>Open <span className="break-all font-mono">{asking}</span>?</>}
        confirmLabel="Open"
        onCancel={() => setAsking(null)}
        onConfirm={() => {
          if (asking) openTab(asking)
          setAsking(null)
        }}
      />
    </>
  )
}

export const pageRenderer: Renderer = {
  id: 'page',
  kinds: ['page'],
  runs: 'frame',
  previewLimit: PAGE_PREVIEW_LIMIT,
  embeds: false,
  fills: true,
  // The pick is proposed by the platform's script the relay puts in the page, passed on by the wrapper (core's
  // `pagePick.ts`); the page says where each pin's part is drawn (`pagePins.ts`), and the pins are drawn over it here.
  comments: { parts: ['element', 'area'] },
  render: props => <PageFrame {...props} />,
}
