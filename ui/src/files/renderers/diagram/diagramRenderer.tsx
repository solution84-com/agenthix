/**
 * A diagram artefact (artefacts spec section 5 and *Screens*): a Mermaid file, with a **Diagram · Source** switch.
 * Source is its text, drawn as code by trusted code in hq's page. Diagram is drawn by the diagram viewer on the files
 * address (`diagramFrame.tsx`), where Mermaid runs in a frame with an origin of its own, as a page artefact does.
 */
import { useState } from 'react'
import { DIAGRAM_VIEWER_PATH } from '@agenthix/core'
import type { Renderer, RendererProps } from '../../renderer'
import { ViewTabs } from '../ViewControls'
import { TEXT_LIMIT, useTextFile } from '../text/useTextFile'
import { CodeSurface } from '../code/CodeSurface'
import { DiagramFrame } from './diagramFrame'

export { diagramViewerSource } from './diagramFrame'

type Mode = 'diagram' | 'source'
const TABS = [{ value: 'diagram' as const, label: 'Diagram' }, { value: 'source' as const, label: 'Source' }]

function Source(props: RendererProps) {
  const text = useTextFile(props)
  if (text === null) return null
  return <CodeSurface text={text} language="mermaid" />
}

export function DiagramView(props: RendererProps & { initialMode?: Mode }) {
  const [mode, setMode] = useState<Mode>(props.initialMode ?? 'diagram')
  return (
    <div className="flex h-full flex-col gap-2">
      <div><ViewTabs label="View" tabs={TABS} value={mode} onChange={setMode} /></div>
      {/* A box or an arrow is picked in the drawing alone: Source takes no pick. */}
      <div className="min-h-0 flex-1">{mode === 'diagram' ? <DiagramFrame {...props} /> : <Source {...props} comments={undefined} />}</div>
    </div>
  )
}

export const diagramRenderer: Renderer = {
  id: 'diagram',
  kinds: ['diagram'],
  runs: 'frame',
  previewLimit: TEXT_LIMIT,
  embeds: false,
  fills: true,
  viewer: DIAGRAM_VIEWER_PATH,
  // The pick is proposed by the drawing and passed on by the viewer (core's `diagramViewer.ts`). Pins are not drawn
  // inside the diagram: its comments are listed in the panel.
  comments: { parts: ['node'] },
  render: props => <DiagramView {...props} />,
}
