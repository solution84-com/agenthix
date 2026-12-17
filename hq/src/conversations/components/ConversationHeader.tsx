import { createContext, useContext, type ReactNode } from 'react'

/**
 * Whether a top bar above the conversation shows its title below `lg` (a page's own header on a phone), so the header
 * leaves it out there. The dock says false beside or over a page, where nothing above names the conversation.
 */
export const TitleInTopBar = createContext(true)

/**
 * In the chat panel the header is the panel's one bar (polish round 1, g2-archive-3 A): 48 px, the panel's padding and
 * hairline, its tools at the panel's edge rather than in a centred column, as the list's bar has them.
 */
export const HeaderInPanel = createContext(false)

/**
 * The header every conversation shares (the unit's collaboration members spec, *The header*): one bar. The
 * conversation's picture on the left, beside two short lines, the conversation's own title (cut with … when long, the
 * whole title as its tooltip) and under it where and with whom ("Storefront · Mia, Kernel and Scout"); the ⋯ menu on
 * the right, centred on the bar. A hairline the panel's full width under it marks where the thread starts (owner,
 * 6 Nov: no line cut short inside the bar, but a clear edge). On a phone the title is in the top bar, so the bar shows
 * the second line alone; where no top bar shows it (`TitleInTopBar`), the title stays at every width.
 */
export function ConversationHeader({ title, avatar, line, tools }: { title: string; avatar: ReactNode; line: ReactNode; tools: ReactNode }) {
  const shown = title || 'New conversation'
  const above = useContext(TitleInTopBar)
  const inPanel = useContext(HeaderInPanel)
  return (
    <div className="w-full shrink-0 border-b border-border-subtle">
    <div
      className={inPanel ? 'flex h-12 w-full items-center gap-2 px-3' : 'mx-auto flex w-full max-w-[720px] items-center gap-3 px-4 py-3 max-lg:py-2'}
      data-testid="conversation-header"
    >
      <div className="shrink-0" data-testid="conversation-header-avatar">{avatar}</div>
      <div className="min-w-0 flex-1">
        <h1 className={`truncate text-small font-medium text-text-primary ${above ? 'max-lg:hidden' : ''}`} title={shown} data-testid="conversation-header-title">{shown}</h1>
        <div className="truncate text-micro text-text-muted max-lg:text-small max-lg:text-text-secondary" data-testid="conversation-header-line">{line}</div>
      </div>
      <div className="flex shrink-0 items-center justify-end">{tools}</div>
    </div>
    </div>
  )
}
