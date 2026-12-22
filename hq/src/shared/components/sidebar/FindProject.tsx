import { useState, type ReactNode } from 'react'
import { Link } from 'react-router'
import { Search } from 'lucide-react'
import { FIELD, FOCUS_RING } from '@agenthix/ui/primitives'
import { useQuery, getPins, getProjects } from 'wasp/client/operations'
import type { PlaceNav } from '../../layouts/placeNavTypes'
import { ReadFailedLine } from '../../siteRead'
import { ProjectSpaceRow } from './ProjectSpace'
import { SWITCHER_SEARCH_FROM, switcherPlacement, useSwitcherOpen, type SwitcherSide } from './switcherOpen'
import { usePhoneLayer } from '../slot/SlotContext'
import { projectAt, type PinRef, type ProjectChoice } from './projectChoices'
import { ProjectGroups } from './ProjectGroups'

/**
 * Find a project: inside a project its space first (N19), then, from eight projects, a search (as the space switcher),
 * Pinned then Recent (`ProjectGroups`), and a way to all projects. Choosing one lands on the same section of it. Your space's own project
 * has its own place in the navigation, so it is never offered here.
 */
export function FindProjectList({ nav, onChoose, noPins = false }: { nav: PlaceNav; onChoose: () => void; noPins?: boolean }) {
  const projects = useQuery(getProjects)
  const { data: projectData } = projects
  const { data: pinData } = useQuery(getPins)
  const [search, setSearch] = useState('')
  const offered = ((projectData ?? []) as ProjectChoice[]).filter((p) => !p.personalSpace)

  return (
    <div className="flex min-h-0 flex-col">
      {nav.kind === 'project' && nav.id && <ProjectSpaceRow projectId={nav.id} onChoose={onChoose} />}
      {offered.length >= SWITCHER_SEARCH_FROM && (
        <label className="relative mx-3 my-2 block shrink-0">
          <span className="sr-only">Find a project</span>
          <Search size={13} aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted" />
          <input
            type="search"
            autoFocus
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Find a project"
            className={`w-full rounded-lg py-1.5 pl-8 pr-2.5 text-small ${FIELD}`}
          />
        </label>
      )}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {projects.error && !projectData ? <div className="px-3 py-2"><ReadFailedLine error={projects.error} what="Your projects" retry={() => { void projects.refetch() }} /></div>
          : !projectData ? <p className="px-3 py-2 text-small text-text-muted">Loading…</p>
          : <ProjectGroups
              projects={offered}
              pins={(pinData ?? []) as PinRef[]}
              search={search}
              currentId={nav.kind === 'project' ? nav.id : null}
              hrefOf={(p) => projectAt(p.key, nav.current)}
              onChoose={onChoose}
              noPins={noPins}
            />}
      </div>
      <Link to="/projects" onClick={onChoose} className={`rounded shrink-0 border-t border-border-subtle px-3 py-2 text-small text-link hover:underline ${FOCUS_RING}`}>
        All projects →
      </Link>
    </div>
  )
}

/**
 * A button (a project's name ▾) that opens Find a project under it, or in the Projects panel to the right of the panel
 * (L9); ↓ opens it too (P11). A click outside or Esc closes it, and focus returns.
 */
export function FindProjectButton({ nav, label, className, children, side = 'below', onOpenChange }: {
  nav: PlaceNav
  label: string
  className: string
  children: ReactNode
  side?: SwitcherSide
  onOpenChange?: (open: boolean) => void
}) {
  const { open, setOpen, opener, close, onKeyDown } = useSwitcherOpen(onOpenChange)
  const phone = usePhoneLayer()
  // In the phone's drawer Find a project replaces the second layer, never a third (L15).
  const press = phone
    ? () => phone.showSwitcher({ title: 'Find a project', list: <FindProjectList nav={nav} onChoose={phone.close} noPins /> })
    : () => setOpen(!open)

  return (
    // A flex box, so the button inside shrinks with it and its ▾ never runs past it (into a breadcrumb's "/").
    <span className={side === 'below' ? 'relative flex min-w-0' : 'flex min-w-0'}>
      <button ref={opener} type="button" data-opens-switcher aria-label={label} aria-haspopup="dialog" aria-expanded={open} onClick={press} onKeyDown={phone ? undefined : onKeyDown} className={className}>
        {children}
      </button>
      {open && (
        <>
          <div data-testid="find-project-outside" className="fixed inset-0 z-30" onClick={() => setOpen(false)} />
          <div role="dialog" aria-label="Find a project" className={`${switcherPlacement(side)} z-40 flex max-h-[70vh] w-64 flex-col rounded-xl border border-border bg-popover shadow-pop`}>
            <FindProjectList nav={nav} onChoose={close} />
          </div>
        </>
      )}
    </span>
  )
}
