import { useState, type ReactNode } from 'react'
import { AppShell } from './AppShell'
import type { Breadcrumb } from './ScreenBar'
import { usePhoneActions, type PhoneAction } from './phoneActions'
import { HeadingLineSlot } from './HeadingLine'

interface AppLayoutProps {
  children: ReactNode
  breadcrumbs?: Breadcrumb[]
  title?: string
  /** The thing's pin, just right of the title: where a space is pinned from (N6a). */
  titlePin?: ReactNode
  subtitle?: string
  action?: ReactNode
  /** The page's actions on a phone, behind the top bar's ⋯ (the main one first); `action` is then drawn from `lg` up. */
  phoneActions?: PhoneAction[]
  /** Below `lg`, in place of the standard top bar (☰ and the title): a sub-page's, with ‹ Back. */
  mobileHeader?: ReactNode
  /**
   * From `lg` up, the title's left and right edge is the screen bar's 24 px, as the shell kit draws every screen; the
   * page's content then uses `lg:px-6` too. Pages not yet moved to it keep 32 px.
   */
  screenBarEdge?: boolean
}

export function AppLayout({ children, breadcrumbs, title, titlePin, subtitle, action, phoneActions, mobileHeader, screenBarEdge }: AppLayoutProps) {
  return (
    <AppShell breadcrumbs={breadcrumbs} mobileHeader={mobileHeader}>
      <AppLayoutBody title={title} titlePin={titlePin} subtitle={subtitle} action={action} phoneActions={phoneActions} screenBarEdge={screenBarEdge}>{children}</AppLayoutBody>
    </AppShell>
  )
}

// Inside the shell, so the actions reach the frame's top bar whether the root draws the frame or the page does.
function AppLayoutBody({ children, title, titlePin, subtitle, action, phoneActions, screenBarEdge }: Omit<AppLayoutProps, 'breadcrumbs' | 'mobileHeader'>) {
  const onPhone = usePhoneActions(phoneActions) && !!phoneActions?.length
  const [line, setLine] = useState<HTMLElement | null>(null)
  return (
    <HeadingLineSlot.Provider value={title ? line : undefined}>
      {title && (
        <div className={`border-b border-border-subtle bg-surface-1 shrink-0 px-4 ${screenBarEdge ? 'lg:px-6' : 'lg:px-8'} py-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3`}>
          <div className="min-w-0 flex-1 basis-64">
            <div className="flex min-w-0 items-start gap-4">
              {titlePin
                ? <div className="flex min-w-0 items-center gap-1"><h1 className="min-w-0 break-words text-h1 leading-8 font-medium text-text-primary">{title}</h1>{titlePin}</div>
                : <h1 className="min-w-0 text-h1 leading-8 font-medium text-text-primary">{title}</h1>}
              {/* The heading's "Not up to date" line (HeadingLine): as tall as the title's first line, so it adds no height; no time on a phone. */}
              <div ref={setLine} data-testid="heading-line" className="ml-auto flex h-8 shrink-0 items-center whitespace-nowrap empty:hidden max-sm:[&_[data-read-at]]:hidden" />
            </div>
            {subtitle && <p className="text-body text-text-secondary mt-0.5">{subtitle}</p>}
          </div>
          {action && <div className={`flex shrink-0 flex-wrap items-center gap-2 ${onPhone ? 'max-lg:hidden' : ''}`}>{action}</div>}
        </div>
      )}
      <main className="flex-1 min-w-0 overflow-y-auto">
        {children}
      </main>
    </HeadingLineSlot.Provider>
  )
}
