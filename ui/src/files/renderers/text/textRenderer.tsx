import type { Renderer, RendererProps } from '../../renderer'
import { useMemo } from 'react'
import { TextLines } from './TextLines'
import { CommentLayer } from '../../comments/CommentLayer'
import { linePlacing } from '../../comments/linePlacing'
import { TEXT_LIMIT, useTextFile } from './useTextFile'

/** Plain text, wrapped so a long line never scrolls the page sideways. Drawn as text and never as HTML. */
export function TextView(props: RendererProps) {
  const text = useTextFile(props)
  const placing = useMemo(() => linePlacing(text ?? ''), [text])
  if (text === null) return null
  return <CommentLayer comments={props.comments} placing={placing}><TextLines text={text} /></CommentLayer>
}

export const textRenderer: Renderer = {
  id: 'text',
  kinds: ['text'],
  runs: 'page',
  previewLimit: TEXT_LIMIT,
  embeds: false,
  comments: { parts: ['lines'] },
  render: props => <TextView {...props} />,
}
