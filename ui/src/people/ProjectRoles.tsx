import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { CheckGlyph, ChevronDownGlyph } from '../primitives/Glyphs'
import { CONTROL_HEIGHT, DISABLED, FIELD, ROW_CHOSEN, ROW_ITEM } from '../primitives/controlStyles'
import { MENU_ITEM, MENU_ITEM_CHOSEN, PopSheet } from '../primitives/Menus'
import { PROJECT_ROLE_CHOICES, PROJECT_ROLE_SAYS, projectRoleLabel } from './personLines'
import type { ProjectRoleData } from './types'

/** Why a role can't be chosen here, or undefined when it can. */
export type RoleRefused = (role: ProjectRoleData) => string | undefined

/** Nobody raises their own role in a project (adr-0232): every role above the one they have is greyed. */
export const refuseRaisingOwn = (own: ProjectRoleData): RoleRefused =>
  role => (PROJECT_ROLE_CHOICES.indexOf(role) > PROJECT_ROLE_CHOICES.indexOf(own) ? "You can't raise your own role" : undefined)

function Words({ role, says }: { role: ProjectRoleData; says: string }) {
  return (
    <span className="grid min-w-0 flex-1 grid-cols-[4rem_minmax(0,1fr)] gap-x-2 text-left">
      <span className="font-medium text-text-primary">{projectRoleLabel(role)}</span>
      <span className="font-normal text-text-secondary">{says}</span>
    </span>
  )
}

/** A project's four roles in a form, each saying what it allows, one chosen. */
export function ProjectRoleField({ label, value, onChange, refused }: {
  label: string
  value: ProjectRoleData | null
  onChange: (role: ProjectRoleData) => void
  /** A role it names is greyed, its reason in place of what the role allows. */
  refused?: RoleRefused
}) {
  const name = `role-${label}`
  return (
    <fieldset>
      <legend className="mb-1 text-small text-text-muted">{label}</legend>
      {PROJECT_ROLE_CHOICES.map(r => {
        const why = refused?.(r)
        return (
          <label key={r} className={`flex items-start gap-3 rounded-lg px-3 py-2 text-small max-sm:min-h-11 ${why ? 'cursor-not-allowed opacity-40' : `cursor-pointer ${r === value ? ROW_CHOSEN : ROW_ITEM}`}`}>
            <input type="radio" name={name} className="mt-0.5 size-4 shrink-0 accent-accent" disabled={!!why} checked={r === value} onChange={() => onChange(r)} />
            <Words role={r} says={why ?? PROJECT_ROLE_SAYS[r]} />
          </label>
        )
      })}
    </fieldset>
  )
}

/** A role in a row: the role alone, opening the four with what each allows. */
export function ProjectRoleMenu({ label, value, onChange, why, refused, note, align = 'left' }: {
  /** Whose role it is: "Grower's role here". */
  label: string
  value: ProjectRoleData
  onChange: (role: ProjectRoleData) => void
  /** Why it can't be changed at all. */
  why?: string
  refused?: RoleRefused
  /** Said under the roles, such as how someone gets one that is greyed. */
  note?: ReactNode
  align?: 'left' | 'right'
}) {
  const [open, setOpen] = useState(false)
  const items = useRef<HTMLDivElement>(null)
  // Up and Down move through a menu's items; Tab reaches them too.
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const all = Array.from(items.current?.querySelectorAll<HTMLElement>('[role="menuitemradio"]:not(:disabled)') ?? [])
    if (all.length === 0) return
    e.preventDefault()
    const at = all.indexOf(document.activeElement as HTMLElement)
    all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus()
  }
  return (
    <div className="relative inline-block max-w-full" onKeyDown={open ? onKeyDown : undefined}>
      <button
        type="button" aria-label={`${label}: ${projectRoleLabel(value)}`} aria-haspopup="menu" aria-expanded={open} disabled={!!why} title={why} onClick={() => setOpen(!open)}
        className={`${CONTROL_HEIGHT} flex w-28 max-w-full items-center gap-2 rounded-lg px-2.5 text-small max-sm:min-h-11 ${FIELD} ${DISABLED}`}
      >
        <span className="min-w-0 flex-1 truncate text-left">{projectRoleLabel(value)}</span>
        <ChevronDownGlyph size={14} className="shrink-0 text-text-muted" />
      </button>
      {open && (
        <PopSheet label={label} onClose={() => setOpen(false)} width="sm:w-[27rem]" align={align}>
          <div ref={items}>
            {PROJECT_ROLE_CHOICES.map(r => {
              const no = refused?.(r)
              return (
                <button
                  key={r} type="button" role="menuitemradio" aria-checked={r === value} disabled={!!no}
                  onClick={() => { setOpen(false); if (r !== value) onChange(r) }} className={r === value ? MENU_ITEM_CHOSEN : MENU_ITEM}
                >
                  <span className="mt-0.5 flex w-4 shrink-0 justify-center">{r === value && <CheckGlyph size={14} />}</span>
                  <Words role={r} says={no ?? PROJECT_ROLE_SAYS[r]} />
                </button>
              )
            })}
          </div>
          {note && <div className="border-t border-border-subtle px-3 py-2 text-small text-text-muted">{note}</div>}
        </PopSheet>
      )}
    </div>
  )
}
