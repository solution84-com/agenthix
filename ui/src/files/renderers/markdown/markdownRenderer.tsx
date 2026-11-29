import { useMemo, useState, type ReactNode } from 'react'
import type { Renderer, RendererProps } from '../../renderer'
import { CodeSurface } from '../code/CodeSurface'
import { ViewTabs } from '../ViewControls'
import { TextView } from '../text/textRenderer'
import { TEXT_LIMIT, useTextFile } from '../text/useTextFile'
import { CommentLayer } from '../../comments/CommentLayer'
import { blockPlacing } from '../../comments/linePlacing'

/**
 * What the caller draws Markdown with (hq passes its `MarkdownMessage`); ui never imports a Markdown library. With
 * `sourceLines`, each block it draws carries its source lines as `data-src-lines="12-14"`, for Comments mode.
 */
export type RenderMarkdown = (markdown: string, options?: { sourceLines?: boolean }) => ReactNode

function MarkdownView({ renderMarkdown, ...props }: RendererProps & { renderMarkdown: RenderMarkdown }) {
  const text = useTextFile(props)
  const [view, setView] = useState<'read' | 'source'>('read')
  const placing = useMemo(() => blockPlacing(text ?? ''), [text])
  if (text === null) return null
  const comments = props.comments
  const embedded = props.mode === 'embedded'
  return (
    <div>
      {!embedded && (
        <div className="mb-3">
          <ViewTabs label="View" value={view} onChange={setView} tabs={[{ value: 'read', label: 'Read' }, { value: 'source', label: 'Source' }]} />
        </div>
      )}
      {embedded || view === 'read'
        ? (
          <CommentLayer comments={comments} placing={placing}>
            <div className="text-body text-text-primary">{comments ? renderMarkdown(text, { sourceLines: true }) : renderMarkdown(text)}</div>
          </CommentLayer>
        )
        : <CodeSurface text={text} language="markdown" wrapStart comments={comments} />}
    </div>
  )
}

/** Markdown drawn by the caller's `renderMarkdown`, with Read and Source when opened and Read alone when embedded. */
export function createMarkdownRenderer(renderMarkdown: RenderMarkdown): Renderer {
  return {
    id: 'markdown',
    kinds: ['markdown'],
    runs: 'page',
    previewLimit: TEXT_LIMIT,
    // Only images draw inside a page (spec part 2, *Embedded files*); a Markdown file embedded is a card.
    embeds: false,
    comments: { parts: ['block', 'lines'] },
    render: props => <MarkdownView {...props} renderMarkdown={renderMarkdown} />,
  }
}

/**
 * The registry's own entry, for a caller that supplies no Markdown drawing: the file's text, as text. A caller that
 * has one puts `createMarkdownRenderer(...)` before the default list (`withMarkdown`).
 */
export const markdownRenderer: Renderer = {
  id: 'markdown',
  kinds: ['markdown'],
  runs: 'page',
  previewLimit: TEXT_LIMIT,
  embeds: false,
  render: props => <TextView {...props} />,
}
