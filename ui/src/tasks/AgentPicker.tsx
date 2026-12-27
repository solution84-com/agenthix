import { useEffect, useRef, useState, type ReactNode } from 'react'
import { X, Check, ChevronDown } from 'lucide-react'
import { AgentAvatar } from '../sessions/SessionComponents'
import { CONTROL_HEIGHT, FIELD } from '../primitives/controlStyles'
import { MENU_ITEM, MENU_ITEM_CHOSEN } from '../primitives/Menus'
import { ConnectedAgentAvatar, connectedAgentName, type ConnectedAgent } from './connectedAgent'

export interface AgentPickerOption {
  id: string
  name: string
  handle?: string
}

export interface AgentPickerProps {
  currentAgentId: string | null
  /** The connected agent that has it, where none of `agents` does: shown and may be taken off, never offered. */
  connected?: ConnectedAgent | null
  agents: AgentPickerOption[]
  onAssign: (id: string | null) => void
  /** Greyed, with `disabledReason` as its tooltip: a refusal known in advance (a project Viewer). */
  disabled?: boolean
  disabledReason?: string
}

/** A task's agent, drawn as every field is (white, bordered, 36 px; 44 px on a phone), the agent's own avatar in it. */
export function AgentPicker({ currentAgentId, connected = null, agents, onAssign, disabled = false, disabledReason }: AgentPickerProps) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  // Closed by Escape or by a choice, the focus goes back to it, so the keyboard keeps its place.
  const close = () => { button.current?.focus(); setOpen(false) }
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { button.current?.focus(); setOpen(false) } }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])
  const agent = agents.find(a => a.id === currentAgentId) ?? null
  const now: { name: string; avatar: ReactNode } | null = agent ? { name: agent.name, avatar: <AgentAvatar name={agent.name} size="sm" /> }
    : connected && { name: connectedAgentName(connected), avatar: <ConnectedAgentAvatar agent={connected} /> }

  return (
    <div className="relative">
      {open && <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />}
      <button
        ref={button}
        type="button"
        aria-label={`Agent: ${now?.name ?? 'No agent'}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        title={disabled ? disabledReason : undefined}
        onClick={() => setOpen(v => !v)}
        className={`${CONTROL_HEIGHT} w-full flex items-center gap-2 rounded-lg pl-1.5 pr-2.5 text-small ${FIELD}`}
      >
        {now ? (
          <>
            {now.avatar}
            <span className="flex-1 text-left truncate" title={now.name}>{now.name}</span>
          </>
        ) : (
          <span className="flex-1 pl-1 text-left text-text-muted">No agent</span>
        )}
        <ChevronDown size={14} aria-hidden className="text-text-muted shrink-0" />
      </button>

      {open && (
        <div role="menu" aria-label="Agent" className="absolute top-full left-0 mt-1 z-20 w-full min-w-48 max-h-72 overflow-y-auto bg-popover border border-border rounded-xl p-1.5 shadow-pop">
          {agents.map(a => (
            <button
              key={a.id}
              type="button"
              role="menuitemradio"
              aria-checked={a.id === currentAgentId}
              onClick={() => { close(); onAssign(a.id) }}
              className={`${a.id === currentAgentId ? MENU_ITEM_CHOSEN : MENU_ITEM} items-center!`}
            >
              <AgentAvatar name={a.name} size="sm" />
              <span className="flex-1 min-w-0 truncate">{a.name}</span>
              {a.id === currentAgentId && <Check size={14} aria-hidden className="shrink-0" />}
            </button>
          ))}
          {now && (
            <div className="mt-1 border-t border-border-subtle pt-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => { close(); onAssign(null) }}
                className={`${MENU_ITEM} items-center!`}
              >
                <span className="w-6 h-6 rounded-lg bg-chip flex items-center justify-center shrink-0">
                  <X size={12} aria-hidden className="text-text-muted" />
                </span>
                Unassign
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
