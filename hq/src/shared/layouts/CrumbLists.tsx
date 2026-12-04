import { ChevronDown } from 'lucide-react'
import { FindProjectButton } from '../components/sidebar/FindProject'
import type { Breadcrumb } from './ScreenBar'
import type { PlaceNav } from './placeNavTypes'

/**
 * The project's part of the breadcrumb: its name ▾, plain text, opening Find a project. Where the bar is too narrow
 * it is the part cut first, long before the space before it, and never below its first few letters (a short name keeps its own width).
 */
export function CrumbListMenu({ crumb, placeNav, current }: { crumb: Breadcrumb; placeNav: PlaceNav; current: boolean }) {
  return (
    <span data-testid="crumb-project" className="flex min-w-[calc(3ch+14px)] shrink-[1000000]">
      <FindProjectButton
        nav={placeNav}
        label={`${crumb.label}, find a project`}
        className="flex min-w-0 max-w-full items-center gap-0.5 text-text-secondary hover:text-text-primary"
      >
        <span className={`min-w-[3ch] truncate ${current ? 'text-text-primary font-medium' : ''}`}>{crumb.label}</span>
        <ChevronDown size={12} className="shrink-0 text-text-muted" aria-hidden />
      </FindProjectButton>
    </span>
  )
}
