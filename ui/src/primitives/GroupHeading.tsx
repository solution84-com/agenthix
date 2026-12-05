import type { ReactNode } from 'react'

/**
 * The words of a group's heading, the one look every list and menu names a group in: small capitals, medium weight,
 * muted. A menu's heading, a Files tool's groups, a panel's groups and a list panel's Pinned and dates all draw it.
 */
export const GROUP_HEADING_WORDS = 'text-micro font-medium uppercase tracking-wide text-text-muted'

/**
 * A group's heading (`GROUP_HEADING_WORDS`) as a heading element of the level given. The caller gives its spacing and
 * layout (`className`): sticky in a scrolling list, a count beside it in a Files tool.
 */
export function GroupHeading({ as: Tag = 'h3', className = '', children }: {
  as?: 'h2' | 'h3' | 'h4'
  className?: string
  children: ReactNode
}) {
  return <Tag className={`${className} ${GROUP_HEADING_WORDS}`.trim()}>{children}</Tag>
}
