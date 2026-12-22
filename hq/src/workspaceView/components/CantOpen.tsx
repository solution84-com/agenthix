import { useContext, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ChevronLeft } from 'lucide-react'
import { useQuery, getWorkspaceRefusal } from 'wasp/client/operations'
import { FILES_BUTTON, FILES_BUTTON_PRIMARY } from '@agenthix/ui/projects'
import type { WorkspaceRefusalView } from '../../branches/views'
import { possessive } from '../words'
import { ReadNudgesHeld } from '@agenthix/ui/attention'
import { pressFailureAnd } from '../../shared/failureWords'
import { NotFound } from '../../notFound/NotFound'
import { noRecord } from '../../notFound/notFoundWords'

const HOME = { href: '/', label: 'Home' }

/** The status of a refused read, when it is one. */
export const statusOf = (error: unknown): number | null => {
  const code = typeof error === 'object' && error !== null ? (error as { statusCode?: unknown }).statusCode : null
  return typeof code === 'number' ? code : null
}

/** A read that cannot change by asking again: not there, or not the person's to read. */
export const isRefused = (error: unknown): boolean => { const s = statusOf(error); return s === 403 || s === 404 }

/**
 * The page in place of the view when a workspace cannot be opened: what is wrong and a way on,
 * never an endless *Loading…*. One that is not there and one the person may not see say the same.
 */
export function CantOpenWorkspace({ workspaceId, onRetry }: { workspaceId: string; onRetry?: () => void }) {
  // Read by the one quiet-retry policy, so a passing failure is not said at once.
  const { data, error, refetch } = useQuery(getWorkspaceRefusal, { workspaceId })
  const held = useContext(ReadNudgesHeld)
  // While the frame line says HQ is not answering, a read that failed says nothing of its own: the one cause is said once.
  if (error && held && !isRefused(error)) return <CantOpenPage back={HOME} title="Opening the workspace…" lines={[]} />
  if (error) {
    const retry = () => { void refetch(); onRetry?.() }
    return <CantOpenPage back={HOME} title="This workspace can't be opened right now" lines={[pressFailureAnd(error)]} retry={retry} />
  }
  const why = data as WorkspaceRefusalView | undefined
  if (!why) return <CantOpenPage back={HOME} title="Opening the workspace…" lines={[]} />
  if (why.reason === 'open') {
    // It can be read after all (access given meanwhile): a reload opens it.
    return <CantOpenPage back={HOME} title="This workspace can be opened now" lines={['Reload the page to open it.']} />
  }
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col overflow-y-auto bg-surface-0" data-testid="workspace-cant-open">
      <NotFound words={noRecord('workspace')} />
    </div>
  )
}

/** A workspace that opened but whose branches could not be read: why, and the way back to its place. */
export function CantReadBranches({ message, back, onRetry }: { message: string; back: { href: string; label: string }; onRetry?: () => void }) {
  const held = useContext(ReadNudgesHeld)
  if (held) return <CantOpenPage back={back} title="Opening the workspace…" lines={[]} />
  return <CantOpenPage back={back} title="This workspace can't be shown right now" lines={[message]} link={{ href: back.href, label: `${possessive(back.label)} workspaces` }} retry={onRetry} />
}

function CantOpenPage({ back, title, lines, link, retry }: {
  back: { href: string; label: string }
  title: string
  lines: ReactNode[]
  link?: { href: string; label: string }
  /** A failure asking again may mend: Try again. A final answer has none. */
  retry?: () => void
}) {
  return (
    <div className="flex h-full min-w-0 flex-1 flex-col bg-surface-0 text-text-primary" data-testid="workspace-cant-open">
      <header className="flex h-11 shrink-0 items-center border-b border-border-subtle bg-surface-1 px-3">
        <Link to={back.href} className="flex items-center gap-1 text-small font-medium text-text-secondary hover:text-text-primary">
          <ChevronLeft size={15} aria-hidden />{back.label}
        </Link>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 py-12">
        <section aria-labelledby="cant-open-title" className="w-full max-w-md space-y-3 rounded-xl border border-border-subtle bg-surface-1 p-6 text-small text-text-secondary">
          <h1 id="cant-open-title" className="text-h2 font-medium text-text-primary">{title}</h1>
          {lines.map((l, i) => <p key={i}>{l}</p>)}
          <div className="flex flex-wrap gap-2 pt-2">
            {retry && <button type="button" className={FILES_BUTTON_PRIMARY} onClick={retry}>Try again</button>}
            <Link to={(link ?? back).href} className={retry ? FILES_BUTTON : FILES_BUTTON_PRIMARY}>{link ? link.label : `Back to ${back.label}`}</Link>
          </div>
        </section>
      </main>
    </div>
  )
}
