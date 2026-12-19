import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode, type RefObject } from 'react'
import { ArrowLeftToLine, ArrowRightToLine, X } from 'lucide-react'
import { BUTTON_GHOST, DISABLED, GroupHeading, SegmentedControl, Tooltip, useRefusal, withoutHover } from '@agenthix/ui/primitives'
import { asHeld, type ChosenFilters, type GroupBy } from '../../../paths'
import { FROM_ANOTHER } from '../../../roadmapWords'
import { DASHED } from '../RoadmapCard'
import type { FromWorld } from './fromChoices'
import { FromPicker } from './FromPicker'
import { FilterRow, Tick } from './Ticks'
import { useAhead } from './useAhead'
import type { ViewPanelState } from './useViewPanel'
import { chosenOf, setTo, withTicked, type CardFilter, type FilterRow as Row } from './viewWords'

const PLACE = {
  docked: 'relative border-l border-border-subtle',
  // Over the roadmap, and under a conversation or a panel of the rail's that is over it too.
  floating: 'absolute bottom-3 right-3 top-16 z-[14] rounded-xl border border-border shadow-pop',
  sheet: 'fixed inset-0 z-40',
} as const

const NO_ROOM = 'There isn’t room beside the roadmap. It docks when there is.'
const HEAD_BUTTON = `flex shrink-0 items-center gap-1 rounded-lg px-1.5 py-1 text-small max-md:min-h-11 max-md:min-w-11 max-md:justify-center ${BUTTON_GHOST}`

/** What has the keys before the panel does: a dialog or a menu open anywhere else. */
const heldElsewhere = (panel: HTMLElement | null) =>
  [...document.querySelectorAll('[aria-modal="true"], [role="alertdialog"], [role="menu"]')].some(el => el !== panel && !panel?.contains(el))

/**
 * How the roadmap is looked at (roadmap.md RD5a): docked at its right, floating over it, or on a phone a full sheet. One
 * element in every place, so docking it or taking it off keeps what is open and typed in it. `opener`: the View button.
 */
export function ViewPanel({ panel, opener, groupBy, onGroupBy, filters, onFilters, rows, world, flow }: {
  panel: ViewPanelState
  opener: RefObject<HTMLElement | null>
  /** None in one project's roadmap, which has parts of its own. */
  groupBy?: GroupBy
  onGroupBy: (groupBy: GroupBy) => void
  filters: ChosenFilters
  onFilters: (next: ChosenFilters) => void
  rows: readonly Row[]
  world: FromWorld
  /** Flow alone has a key (RD8e). */
  flow: boolean
}) {
  const { place, room, takesFocus } = panel
  const root = useRef<HTMLElement>(null)
  const [f, change] = useAhead(filters, onFilters, asHeld)
  const [list, setList] = useState<'from' | CardFilter | null>(null)
  const over = place === 'floating' || place === 'sheet'
  const putAway = useRef(panel.putAway)
  putAway.current = panel.putAway
  const openList = useRef(list)
  openList.current = list

  const was = useRef(place)
  useEffect(() => {
    if (place && takesFocus.current) root.current?.focus({ preventScroll: true })
    // Closed, the keyboard goes back to View; a press somewhere else keeps the focus it took.
    else if (!place && was.current && document.activeElement === document.body) opener.current?.focus({ preventScroll: true })
    if (!place) setList(null)
    takesFocus.current = false
    was.current = place
  }, [place, takesFocus, opener])

  // Esc closes its open list first, then a panel that isn't docked.
  useEffect(() => {
    if (!place) return
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || heldElsewhere(root.current)) return
      const at = document.activeElement
      const away = at !== document.body && !root.current?.contains(at) && !opener.current?.contains(at)
      // A box somewhere else has the key to itself, such as one adding a task.
      if (away && at?.matches('input, textarea, select, [contenteditable]')) return
      if (openList.current && !away) {
        root.current?.querySelector<HTMLElement>('[data-open] :is(button, input)')?.focus()
        setList(null)
      } else if (over) putAway.current()
      else return
      e.preventDefault()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [place, over, opener])
  useEffect(() => {
    if (place !== 'floating') return
    const onDown = (e: PointerEvent) => {
      const at = e.target as Element | null
      if (at && !root.current?.contains(at) && !opener.current?.contains(at) && !at.closest('[aria-modal="true"], [role="alertdialog"]')) putAway.current()
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [place, opener])

  if (!place) return null
  const opens = (key: 'from' | CardFilter) => (open: boolean) => setList(now => (open ? key : now === key ? null : now))
  return (
    <aside
      ref={root} tabIndex={-1} aria-label="View" data-testid="view-panel" data-place={place} {...(place === 'sheet' ? { role: 'dialog', 'aria-modal': true, onKeyDown: keepTabIn } : {})}
      className={`flex w-66 shrink-0 flex-col bg-surface-1 text-text-primary outline-none max-md:w-auto ${PLACE[place]}`}
    >
      <header className="flex shrink-0 items-center border-b border-border-subtle py-2 pl-4 pr-2">
        <h2 className="mr-auto text-body font-medium">View</h2>
        <button type="button" disabled={Object.keys(f).length === 0} onClick={() => change(() => ({}))} className={HEAD_BUTTON}>Reset</button>
        {place !== 'sheet' && <DockButton docked={place === 'docked'} room={room} panel={panel} />}
        <Tooltip label="Close" side="bottom"><button type="button" aria-label="Close" onClick={panel.close} className={HEAD_BUTTON}><X size={16} aria-hidden /></button></Tooltip>
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        {groupBy && (
          <Part title="Group by">
            <SegmentedControl<GroupBy> kind="tabs" label="Group by" value={groupBy} onChange={onGroupBy} options={[{ value: 'project', label: 'Project' }, { value: 'date', label: 'Date' }, { value: 'product', label: 'Product' }]} />
          </Part>
        )}
        <Part title="Milestones from">
          <FromPicker world={world} from={f.from ?? []} onTick={(value, on) => change(now => withTicked(now, 'from', value, on))} open={list === 'from'} onOpen={opens('from')} />
          <div className="-mx-2 mt-1"><Tick name="Tasks with no milestone" on={f.noMilestone !== false} onChange={on => change(now => ({ ...now, noMilestone: on ? undefined : false }))} /></div>
          <div className="-mx-2"><Tick name="Operational work" on={f.operational !== false} onChange={on => change(now => ({ ...now, operational: on ? undefined : false }))} /></div>
        </Part>
        <Part title="Cards">
          {rows.map(r => (
            <FilterRow
              key={r.key} label={r.label} value={setTo(chosenOf(r, f[r.key]))} choices={r.choices} chosen={f[r.key] ?? []}
              open={list === r.key} onOpen={opens(r.key)} onTick={(value, on) => change(now => withTicked(now, r.key, value, on))}
            />
          ))}
        </Part>
        {flow && (
          <Part title="Key">
            <p className="flex items-center gap-2.5 text-small text-text-primary"><span aria-hidden className={`h-4 w-7 shrink-0 rounded ${DASHED}`} />{FROM_ANOTHER}</p>
          </Part>
        )}
      </div>
    </aside>
  )
}

const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="border-b border-border-subtle px-4 py-3">
    <GroupHeading className="pb-2">{title}</GroupHeading>
    {children}
  </section>
)

/** One button through docking and undocking, so it keeps the focus. With no room to dock, it says so. */
function DockButton({ docked, room, panel }: { docked: boolean; room: boolean; panel: ViewPanelState }) {
  const refused = useRefusal(docked || room ? undefined : { reason: NO_ROOM })
  return (
    <>
      <Tooltip label={refused.tooltip ?? ''} side="bottom" wrap disabled={!refused.tooltip}>
        <button type="button" onClick={docked ? panel.undock : panel.dock} {...refused.props} className={refused.tooltip ? `${withoutHover(HEAD_BUTTON)} ${DISABLED}` : HEAD_BUTTON}>
          {docked ? <ArrowLeftToLine size={14} aria-hidden /> : <ArrowRightToLine size={14} aria-hidden />}{docked ? 'Undock' : 'Dock'}
        </button>
      </Tooltip>
      {refused.dialog}
    </>
  )
}

/** A full sheet covers the page, so Tab goes round inside it. */
function keepTabIn(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'Tab') return
  const stops = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled):not([tabindex="-1"]), input:not(:disabled)')]
  const first = stops[0], last = stops.at(-1), at = document.activeElement
  if (e.shiftKey ? at === first || at === e.currentTarget : at === last) { e.preventDefault(); (e.shiftKey ? last : first)?.focus() }
}
