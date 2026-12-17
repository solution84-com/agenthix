import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Check } from 'lucide-react'
import { MENU_ITEM } from '@agenthix/ui/primitives'

/**
 * One item of a panel's ⋯ menu, the one shape both the conversation's and the Conversations list's use (polish round 1,
 * g2-menus m1): an icon, its name, a second line only where the effect isn't obvious, and at the right a count, the
 * current choice, ✓ or ▸. Danger is red.
 */
export function MenuRow({ icon, label, line, end, endWords, checked, danger = false, disabled = false, href, role = 'menuitem', onClick }: {
  icon: ReactNode
  label: string
  line?: string
  /** At the right: a count, or the current choice ("All", "Juniper, Scout ▸"). */
  end?: ReactNode
  /** The current choice in words, where `end` is drawn with more than words (Agents: "All ▸"). */
  endWords?: string
  /** A checkbox item (Keep it): ✓ at the right while on. */
  checked?: boolean
  danger?: boolean
  disabled?: boolean
  href?: string
  role?: 'menuitem' | 'menuitemcheckbox'
  onClick: () => void
}) {
  const inner = (
    <>
      <span aria-hidden className="mt-0.5 flex shrink-0 text-text-muted">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block">{label}</span>
        {line && <span className="block text-micro text-text-muted">{line}</span>}
      </span>
      {end !== undefined && end !== null && (
        <span aria-hidden data-testid="menu-end" className="mt-0.5 shrink-0 text-micro text-text-muted">{end}</span>
      )}
      {checked && <Check size={14} aria-hidden className="mt-0.5 shrink-0 text-text-primary" />}
    </>
  )
  const cls = `${MENU_ITEM} ${danger ? 'text-danger!' : ''}`
  // Named as read: "Artefacts, 3", "Agents, Juniper, Scout". The line, where there is one, stays its description.
  const words = typeof end === 'number' || typeof end === 'string' ? `${label}, ${end}` : endWords ? `${label}, ${endWords}` : undefined
  const named = words ? { 'aria-label': words, 'aria-description': line } : {}
  if (href) return <Link to={href} role="menuitem" onClick={onClick} className={cls} {...named}>{inner}</Link>
  return (
    <button
      type="button"
      role={role}
      aria-checked={role === 'menuitemcheckbox' ? !!checked : undefined}
      disabled={disabled}
      onClick={onClick}
      className={cls}
      {...named}
    >
      {inner}
    </button>
  )
}

/** The line between a menu's groups: what you can look at · what you can change · putting it away. */
export const MenuLine = () => <div role="separator" className="my-1 border-t border-border-subtle" />

/** The groups that have something in them, a line between each. */
export function MenuGroups({ groups }: { groups: ReactNode[][] }) {
  const shown = groups.map((g) => g.filter(Boolean)).filter((g) => g.length > 0)
  return <>{shown.map((g, i) => <div key={i} role="group">{i > 0 && <MenuLine />}{g}</div>)}</>
}
