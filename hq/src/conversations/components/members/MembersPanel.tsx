import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, LogOut, UserPlus } from 'lucide-react'
import {
  getConversationMembers, leaveConversation, removeConversationMember, setConversationMemberRole, useQuery,
} from 'wasp/client/operations'
import type { ConversationHeaderView, ConversationMemberView } from '@agenthix/core'
import { Button, ConfirmDialog, FOCUS_RING } from '@agenthix/ui/primitives'
import { ReadFailure, ShowAttention, isFinal, useBackgroundRead } from '@agenthix/ui/attention'
import { AuthedAgentAvatar } from '../../../shared/components/AuthedAgentAvatar'
import { AuthedPersonAvatar } from '../../../people/AuthedPersonAvatar'
import { actionErrorText } from '../../hooks/threadState'
import { firstAgentName, homeWords } from './headerWords'
import { ACTION_ICONS, MemberRow, type RowAction } from './MemberRow'
import { addedByWords, leaveWords, removeWords, roleWords, startedIt } from './membersWords'
import { ONLY_YOURS } from '../agentConversations/agentConversationWords'
import { AddPersonDialog, usePeopleToAdd } from './AddPersonDialog'
import { AddAgentDialog } from './AddAgentDialog'
import { MentionSwitch } from './MentionSwitch'

type Confirming = { kind: 'remove'; member: ConversationMemberView } | { kind: 'leave' }

const SECTION = 'flex items-center justify-between px-2 pb-1 pt-3 text-micro font-medium uppercase tracking-wide text-text-muted'

/**
 * Members (the unit's collaboration members spec): the conversation's people and agents with their roles, over the
 * thread and its header, with the way back. Any member adds people and agents, and leaves; an admin also makes
 * someone admin or a member again, and removes. Removing and leaving ask first (their work stops at once); the last
 * admin leaving is told who becomes admin, the last person that leaving deletes it. A press that failed opens the
 * dialog that says why, with Try again unless the answer is final; a read that did not come back is said in place of the list.
 */
export function MembersPanel({ conversationId, title, header, leadId, me, agentConversation = false, onClose, onLeft, onChangeHome }: {
  conversationId: string
  /** The conversation's lead agent (`Conversation.agentId`), with or without a member row of its own. */
  leadId: string | null
  title: string
  header: ConversationHeaderView | undefined
  me: string | null
  /** An agent conversation: nobody is added to it (hq refuses), so no Add is offered. */
  agentConversation?: boolean
  onClose: () => void
  /** They left, or left and so deleted it: the conversation is no longer theirs to show. */
  onLeft: () => void
  onChangeHome?: () => void
}) {
  const query = useQuery(getConversationMembers, { conversationId })
  const read = useBackgroundRead(query, { what: 'The members' })
  const view = query.data
  const [adding, setAdding] = useState<'person' | 'agent' | null>(null)
  const [confirming, setConfirming] = useState<Confirming | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<{ title: string; text: string; retry?: () => void } | null>(null)
  const inIt = useMemo(() => new Set((view?.members ?? []).map(m => m.whoId)), [view])
  const people = usePeopleToAdd(adding === 'person', me, inIt)
  useEffect(() => {
    // Escape closes a menu or a dialog over Members first, never both at once.
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !adding && !confirming && !document.querySelector('[role="menu"], [role="dialog"]')) onClose() }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [onClose, adding, confirming])

  const press = async (what: string, action: () => Promise<unknown>, then?: () => void) => {
    setBusy(true)
    try {
      await action()
      setConfirming(null)
      then?.()
    } catch (err) {
      // A failure that asking again may change keeps the confirmation open under the dialog, which offers Try again
      // (handler 1); a final answer closes it, since pressing again would only be refused again.
      const final = isFinal(err)
      if (final) setConfirming(null)
      setProblem({ title: what, text: actionErrorText(err), ...(final ? {} : { retry: () => void press(what, action, then) }) })
    } finally {
      setBusy(false)
    }
  }

  const admin = view?.role === 'ADMIN'
  const rowsOf = (kind: 'person' | 'agent') => (view?.members ?? []).filter(m => m.kind === kind)
  const peopleRows = rowsOf('person')
  const agentRows = rowsOf('agent')
  // The lead may have no member row of its own (a conversation started with it): the header lists it among the others.
  const leads = (header?.others ?? []).filter(o => o.kind === 'agent' && o.id === leadId && !agentRows.some(a => a.whoId === o.id))
  const isLead = (m: ConversationMemberView) => m.kind === 'agent' && m.whoId === leadId
  const actionsFor = (m: ConversationMemberView): RowAction[] => {
    if (!admin || isLead(m) || (m.kind === 'person' && m.whoId === me)) return []
    const remove: RowAction = { label: 'Remove from the conversation', icon: ACTION_ICONS.remove, danger: true, onPick: () => setConfirming({ kind: 'remove', member: m }) }
    if (m.kind === 'agent') return [remove]
    const role: RowAction = m.role === 'ADMIN'
      ? { label: 'Make member', icon: ACTION_ICONS.demote, onPick: () => void press(`${m.name} is still an admin`, () => setConversationMemberRole({ conversationId, memberId: m.id, role: 'MEMBER' })) }
      : { label: 'Make admin', icon: ACTION_ICONS.promote, onPick: () => void press(`${m.name} was not made admin`, () => setConversationMemberRole({ conversationId, memberId: m.id, role: 'ADMIN' })) }
    return [role, remove]
  }

  let body
  if (!view) {
    if (read.failedWithoutData) body = query.error && isFinal(query.error) ? <ReadFailure what="The members" final={actionErrorText(query.error)} /> : read.nudge
    else body = <p className="px-2 py-3 text-small text-text-muted">Loading…</p>
  } else {
    const leave = leaveWords(view, title)
    body = (
      <>
        {read.nudge && <div className="px-2 pb-1">{read.nudge}</div>}
        <div className={SECTION}>
          <span>People · {peopleRows.length}</span>
          {!agentConversation && <AddButton label="Add people" onClick={() => setAdding('person')} />}
        </div>
        <ul aria-label="People">
          {peopleRows.map(m => (
            <MemberRow key={m.id} name={m.name} you={m.whoId === me} role={m.role} actions={actionsFor(m)}
              line={startedIt(m) ? 'Started it' : null}
              face={<AuthedPersonAvatar person={{ userId: m.whoId, name: m.name, avatarUrl: m.avatarUrl }} size="md" />} />
          ))}
        </ul>
        <div className={`${SECTION} border-t border-border-subtle mt-2`}>
          <span>Agents · {agentRows.length + leads.length}</span>
          {!agentConversation && <AddButton label="Add an agent" onClick={() => setAdding('agent')} />}
        </div>
        <ul aria-label="Agents">
          {leads.map(a => (
            <MemberRow key={a.id} name={a.name} you={false} role={null} actions={[]} line="Lead · decides who answers"
              face={<AuthedAgentAvatar name={a.name} avatarUrl={a.avatarUrl} size="md" />} />
          ))}
          {agentRows.map(m => (
            <MemberRow key={m.id} name={m.name} you={false} role={null} actions={actionsFor(m)} line={isLead(m) ? 'Lead · decides who answers' : addedByWords(view.members, m, me)}
              face={<AuthedAgentAvatar name={m.name} avatarUrl={m.avatarUrl} size="md" />} />
          ))}
        </ul>
        {header?.agentsAnswerOnlyWhenMentioned !== undefined && (
          <MentionSwitch conversationId={conversationId} on={header.agentsAnswerOnlyWhenMentioned} admin={admin} />
        )}
        <p className="mt-3 px-2 text-small text-text-secondary" data-testid="members-role-words">{agentConversation ? ONLY_YOURS : roleWords(view, me)}</p>
        <div className="mt-3 px-2">
          <Button variant="secondary" leadingIcon={<LogOut size={14} />} onClick={() => setConfirming({ kind: 'leave' })}>Leave the conversation</Button>
        </div>
        {confirming?.kind === 'leave' && (
          <ConfirmDialog
            open title={leave.title} confirmLabel={leave.confirm} destructive busy={busy}
            description={<>{leave.body.map(p => <p key={p} className="mt-2 first:mt-0">{p}</p>)}</>}
            onCancel={() => setConfirming(null)}
            onConfirm={() => void press('You are still in the conversation', () => leaveConversation({ conversationId, ...(leave.deletes ? { deleteIfLast: true } : {}) }), onLeft)}
          />
        )}
      </>
    )
  }
  const removing = confirming?.kind === 'remove' ? confirming.member : null
  const removeText = removing ? removeWords(removing) : null

  return (
    <div className="absolute inset-0 z-20 flex flex-col bg-surface-1" data-testid="members-panel" role="region" aria-label="Members">
      <div className="flex shrink-0 items-center gap-2 border-b border-border-subtle px-2 py-2">
        <button type="button" aria-label="Back to the conversation" onClick={onClose}
          className={`flex h-8 w-8 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-hover hover:text-text-primary active:bg-surface-pressed ${FOCUS_RING} max-sm:h-11 max-sm:w-11`}>
          <ChevronLeft size={16} aria-hidden />
        </button>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-small font-medium text-text-primary">Members</h2>
          <p className="truncate text-micro text-text-muted">{[title || 'New conversation', header ? homeWords(header.home) : null].filter(Boolean).join(' · ')}</p>
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-4">{body}</div>
      {removing && removeText && (
        <ConfirmDialog
          open title={removeText.title} description={removeText.body} confirmLabel="Remove" destructive busy={busy}
          onCancel={() => setConfirming(null)}
          onConfirm={() => void press(`${removing.name} was not removed`, () => removeConversationMember({ conversationId, memberId: removing.id }))}
        />
      )}
      {adding === 'person' && (
        <AddPersonDialog
          conversationId={conversationId} title={title} people={people}
          agentName={firstAgentName(header?.others ?? [])}
          onMoveHome={onChangeHome ? () => { setAdding(null); onChangeHome() } : undefined}
          onClose={() => setAdding(null)}
        />
      )}
      {adding === 'agent' && <AddAgentDialog conversationId={conversationId} inIt={new Set([...inIt, ...leads.map(l => l.id)])} onClose={() => setAdding(null)} />}
      <ShowAttention kind="alert" text={problem?.text ?? null} title={problem?.title ?? ''} retry={problem?.retry} onClose={() => setProblem(null)} />
    </div>
  )
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="ghost" size="sm" leadingIcon={<UserPlus size={14} />} onClick={onClick}>
      {label}
    </Button>
  )
}
