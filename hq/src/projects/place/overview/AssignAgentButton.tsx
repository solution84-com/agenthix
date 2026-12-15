import { useState } from 'react'
import { Button, MENU_ITEM, PopSheet } from '@agenthix/ui/primitives'
import type { AgentFaceData } from '@agenthix/ui/people'
import { avatarOf } from '../../agents/avatarOf'

const NO_AGENT = {
  title: 'There is no agent to assign',
  reason: "No agent is in this project yet. One of its admins adds the first one in Members.",
}

/** *Assign an agent* on a task that couldn't start for want of one: the project's own agents, one press each. */
export function AssignAgentButton({ title, agents, busy, onAssign }: {
  title: string
  agents: AgentFaceData[]
  busy: boolean
  onAssign: (agentId: string) => void
}) {
  const [open, setOpen] = useState(false)
  return (
    <span className="relative shrink-0">
      <Button
        size="sm" variant="secondary" className="max-sm:min-h-11" disabled={busy} refusal={agents.length === 0 ? NO_AGENT : undefined}
        aria-label={`Assign an agent to ${title}`} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}
      >
        Assign an agent
      </Button>
      {open && (
        <PopSheet label="Assign an agent" onClose={() => setOpen(false)} width="sm:w-64">
          {agents.map(a => (
            <button key={a.id} type="button" role="menuitem" className={`${MENU_ITEM} !items-center`} onClick={() => { setOpen(false); onAssign(a.id) }}>
              {avatarOf(a, 'sm')}<span className="min-w-0 truncate">{a.name}</span>
            </button>
          ))}
        </PopSheet>
      )}
    </span>
  )
}
