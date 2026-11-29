import { useState, type ReactNode } from 'react'
import { MoreHorizontal, ShieldCheck, ShieldOff, UserMinus } from 'lucide-react'
import { FOCUS_RING, MENU_ITEM, OPENS_MENU, PopSheet, StatePill } from '@agenthix/ui/primitives'

export type RowAction = { label: string; icon: ReactNode; danger?: boolean; onPick: () => void }

export const ACTION_ICONS = {
  promote: <ShieldCheck size={14} />,
  demote: <ShieldOff size={14} />,
  remove: <UserMinus size={14} />,
}

/** One member: their picture, name ("you" beside the viewer's), a short line, their role, and ⋯ with what the viewer may do. */
export function MemberRow({ face, name, you, line, role, actions }: {
  face: ReactNode
  name: string
  you: boolean
  line: string | null
  role: 'ADMIN' | 'MEMBER' | null
  actions: RowAction[]
}) {
  const [open, setOpen] = useState(false)
  return (
    <li className="flex items-center gap-3 px-2 py-2" data-testid="member-row">
      {face}
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate text-small font-medium text-text-primary">{name}</span>
          {you && <span className="shrink-0 text-micro text-text-muted">you</span>}
        </span>
        {line && <span className="block truncate text-micro text-text-muted">{line}</span>}
      </span>
      {role && <StatePill>{role === 'ADMIN' ? 'Admin' : 'Member'}</StatePill>}
      {actions.length > 0 && (
        <div className="relative shrink-0">
          <button
            type="button" aria-label={`${name}: actions`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
            className={`flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-hover hover:text-text-primary active:bg-surface-pressed ${OPENS_MENU} ${FOCUS_RING} max-sm:h-10 max-sm:w-10`}
          >
            <MoreHorizontal size={16} aria-hidden />
          </button>
          {open && (
            <PopSheet label={`${name}: actions`} onClose={() => setOpen(false)} width="sm:w-60">
              {actions.map(a => (
                <button
                  key={a.label} type="button" role="menuitem" onClick={() => { setOpen(false); a.onPick() }}
                  className={`${MENU_ITEM} ${a.danger ? 'text-danger!' : ''}`}
                >
                  <span aria-hidden className="mt-0.5 flex shrink-0">{a.icon}</span>
                  <span className="min-w-0 flex-1">{a.label}</span>
                </button>
              ))}
            </PopSheet>
          )}
        </div>
      )}
    </li>
  )
}
