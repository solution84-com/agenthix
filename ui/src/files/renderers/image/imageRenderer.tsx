import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Renderer, RendererProps } from '../../renderer'
import { ViewTabs } from '../ViewControls'
import { CommentLayer } from '../../comments/CommentLayer'
import { AREA_ATTR, areaKey, areaPlacing } from '../../comments/areaPlacing'
import type { RendererComments } from '../../comments/rendererComments'

function Wrap({ on, className, children }: { on: boolean; className: string; children: ReactNode }) {
  return on ? <span className={className}>{children}</span> : <>{children}</>
}

/** Each comment's area, and the one being picked, as an invisible box over the picture for the layer to pin and outline. */
function AreaMarks({ comments }: { comments: RendererComments }) {
  const areas = [...comments.pins.map(p => p.part), ...(comments.picked ? [comments.picked] : [])]
    .flatMap(p => (p.kind === 'area' ? [p.area] : []))
  return (
    <>
      {areas.map(([l, t, w, h]) => (
        <span key={areaKey([l, t, w, h])} aria-hidden {...{ [AREA_ATTR]: areaKey([l, t, w, h]) }}
          className="pointer-events-none absolute" style={{ left: `${l * 100}%`, top: `${t * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` }} />
      ))}
    </>
  )
}

/** Past this an image is not loaded (spec part 6). */
export const IMAGE_LIMIT = 20 * 1024 * 1024

// A checkered ground, so transparency shows. Its tint is a token and the squares sit on the page's own surface.
const GROUND = {
  backgroundColor: 'var(--color-surface-1)',
  backgroundImage:
    'conic-gradient(var(--color-checker) 25%, transparent 0 50%, var(--color-checker) 0 75%, transparent 0)',
  backgroundSize: '16px 16px',
} as const

/**
 * An image is drawn as an `<img>` from the relay's preview link and never fetched here: the relay sends it as
 * cross-origin readable, and an SVG is only ever an image, so any script in it never runs.
 */
function ImageView({ facts, bytes, mode, report, fact, comments }: RendererProps) {
  const [fit, setFit] = useState(true)
  const [failed, setFailed] = useState(false)
  const [natural, setNatural] = useState<{ width: number; height: number } | null>(null)
  const tooLarge = facts.size > IMAGE_LIMIT
  const picture = useRef<HTMLImageElement>(null)
  const placing = useMemo(() => areaPlacing(() => picture.current), [])

  useEffect(() => {
    if (tooLarge) report({ state: 'failed', reason: 'too-large' })
  }, [tooLarge, report])

  if (tooLarge || failed) return null
  const embedded = mode === 'embedded'
  // Embedded keeps a cap on its height; an opened image fits the view's width and is as tall as it is.
  const size = embedded ? 'max-h-[480px] max-w-full object-contain' : fit ? 'max-w-full' : 'max-w-none shrink-0'
  return (
    <div>
      {!embedded && (
        <div className="mb-3">
          <ViewTabs label="Size" value={fit ? 'fit' : 'full'} onChange={v => setFit(v === 'fit')} tabs={[{ value: 'fit', label: 'Fit' }, { value: 'full', label: '100%' }]} />
        </div>
      )}
      <CommentLayer comments={comments} placing={placing}>
      <div style={GROUND} className="flex overflow-auto rounded-md border border-border-subtle [justify-content:safe_center]">
        {/* In Comments mode the picture is wrapped, so each comment's area sits over it in its own fractions. */}
        <Wrap on={!!comments} className={`relative inline-block ${embedded || fit ? 'max-w-full' : 'max-w-none shrink-0'}`}>
        <img
          ref={picture} draggable={comments ? false : undefined}
          src={bytes.link} alt={facts.name} referrerPolicy="no-referrer" decoding="async" className={`block ${size}`}
          style={!embedded && !fit && natural ? { width: natural.width, height: natural.height } : undefined}
          onLoad={e => {
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget
            if (w > 0 && h > 0) setNatural({ width: w, height: h })
            if (w > 0 && h > 0) fact(`${w.toLocaleString('en-GB')} × ${h.toLocaleString('en-GB')}`)
            report({ state: 'ready' })
          }}
          onError={() => { setFailed(true); report({ state: 'failed', reason: 'unreadable' }) }}
        />
        {comments && <AreaMarks comments={comments} />}
        </Wrap>
      </div>
      </CommentLayer>
    </div>
  )
}

export const imageRenderer: Renderer = {
  id: 'image',
  kinds: ['image'],
  runs: 'page',
  previewLimit: IMAGE_LIMIT,
  embeds: true,
  comments: { parts: ['area'] },
  render: props => <ImageView {...props} />,
}
