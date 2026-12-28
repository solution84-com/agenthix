import { useRef, useState } from 'react'
import { Button, MENU_ITEM, PopSheet } from '@agenthix/ui/primitives'
import type { AgentFaceData } from '@agenthix/ui/people'
import { ReadFailedLine } from '../../../shared/siteRead'
import { avatarOf } from '../../agents/avatarOf'

const NO_AGENT = {
  title: 'There is no agent to assign',
  reason: "No agent is in this project yet. One of its admins adds the first one in Members.",
}

/** *Assign an agent* on a task that couldn't start for want of one: the project's own agents, one press each. */
export function AssignAgentButton({ title, agents, failed, busy, onAssign }: {
  title: string
  /** Undefined until they are read: never told as none. */
  agents: AgentFaceData[] | undefined
  failed?: { error: unknown; retry: () => void }
  busy: boolean
  onAssign: (agentId: string) => void
}) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLSpanElement>(null)
  // The choice goes with its menu: the button is what was pressed, and keeps the keyboard's place.
  const choose = (id: string) => { button.current?.querySelector('button')?.focus(); setOpen(false); onAssign(id) }
  return (
    <span ref={button} className="relative shrink-0">
      <Button
        size="sm" variant="secondary" className="max-sm:min-h-11" disabled={busy} refusal={agents?.length === 0 ? NO_AGENT : undefined}
        aria-label={`Assign an agent to ${title}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
      >
        Assign an agent
      </Button>
      {open && (
        <PopSheet label="Assign an agent" onClose={() => setOpen(false)} width="sm:w-64">
          {!agents && <div className="px-3 py-2 text-small text-text-muted">{failed ? <ReadFailedLine error={failed.error} what="The project’s agents" retry={failed.retry} /> : 'Loading…'}</div>}
          {agents?.map(a => (
            <button key={a.id} type="button" role="menuitem" className={`${MENU_ITEM} !items-center`} onClick={() => choose(a.id)}>
              {avatarOf(a, 'sm')}<span className="min-w-0 truncate">{a.name}</span>
            </button>
          ))}
        </PopSheet>
      )}
    </span>
  )
}
