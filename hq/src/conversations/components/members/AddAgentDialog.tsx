import { useState } from 'react'
import { addConversationMember, getConversationAgentChoices, useQuery } from 'wasp/client/operations'
import type { ConversationAgentView } from '@agenthix/core'
import { FOCUS_RING_INSET, Modal, ROW_ITEM, SearchField } from '@agenthix/ui/primitives'
import { ShowAttention, useBackgroundRead } from '@agenthix/ui/attention'
import { AuthedAgentAvatar } from '../../../shared/components/AuthedAgentAvatar'
import { actionErrorText } from '../../hooks/threadState'

/** Under an agent: the projects it works in that the viewer can access, or "no project of yours". */
export function agentProjectsWords(agent: Pick<ConversationAgentView, 'projects'>): string {
  const names = (agent.projects ?? []).map(p => p.name)
  return `Agent · ${names.length > 0 ? names.join(', ') : 'no project of yours'}`
}

/**
 * Add an agent: any agent in the organisation, each named with its projects so a member picks one knowing where it
 * works. A press adds it at once; a press that failed opens the dialog that says why.
 */
export function AddAgentDialog({ conversationId, inIt, onClose }: { conversationId: string; inIt: ReadonlySet<string>; onClose: () => void }) {
  const query = useQuery(getConversationAgentChoices, { home: 'PERSON' })
  const read = useBackgroundRead(query, { what: 'The agents' })
  const [search, setSearch] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [problem, setProblem] = useState<{ name: string; text: string } | null>(null)
  const agents = (query.data ?? []).filter(a => !inIt.has(a.id) && a.name.toLowerCase().includes(search.trim().toLowerCase()))
  const add = async (agent: ConversationAgentView) => {
    setBusy(agent.id)
    try {
      await addConversationMember({ conversationId, agentId: agent.id })
      onClose()
    } catch (err) {
      setProblem({ name: agent.name, text: actionErrorText(err, 'Could not add the agent') })
      setBusy(null)
    }
  }
  return (
    <Modal open onClose={onClose} title="Add an agent" closeLabel="Close" maxWidth="max-w-md" fullScreenBelow="sm">
      <div className="space-y-2" data-testid="add-agent">
        {read.failedWithoutData ? read.nudge : !query.data ? <p className="text-small text-text-muted">Loading…</p> : (
          <>
            <SearchField label="Find an agent" value={search} onChange={setSearch} placeholder="Find an agent" />
            {agents.length === 0 && <p className="px-2 py-3 text-small text-text-muted">No other agent to add.</p>}
            <ul aria-label="Agents" className="max-h-[50vh] space-y-0.5 overflow-y-auto max-sm:max-h-none">
              {agents.map(a => (
                <li key={a.id}>
                  <button type="button" disabled={busy !== null} onClick={() => void add(a)}
                    className={`flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left max-sm:py-2.5 ${ROW_ITEM} ${FOCUS_RING_INSET}`}>
                    <AuthedAgentAvatar name={a.name} avatarUrl={a.avatarUrl} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-small font-medium text-text-primary">{a.name}</span>
                      <span className="block truncate text-micro text-text-muted">{agentProjectsWords(a)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
      <ShowAttention kind="alert" text={problem?.text ?? null} title={`${problem?.name ?? 'The agent'} was not added`} onClose={() => setProblem(null)} />
    </Modal>
  )
}
