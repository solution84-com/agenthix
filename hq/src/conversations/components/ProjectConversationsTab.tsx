import { useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useAuth } from 'wasp/client/auth'
import { Plus } from 'lucide-react'
import { BUTTON_SECONDARY, FOCUS_RING_INSET, ROW_CHOSEN, ROW_ITEM, SegmentedControl } from '@agenthix/ui/primitives'
import type { Place } from '../../places/placeTypes'
import { rowTime } from '../../places/conversationGroups'
import { useDock } from '../../dock/DockContext'
import { canvasPlaceOf } from '../../dock/startPlace'
import { useStartFromAddress } from '../../dock/useStartFromAddress'
import { conversationParamOf } from '../../dock/dockAddress'
import { basePathOf } from '../../dock/listPlace'
import { InboxFace } from '../../dock/InboxRow'
import { ConversationPicture } from './members/ConversationPicture'
import { ArchivedConversations } from '../archive/ArchivedConversations'
import { threadPath } from '../threadPaths'
import { useProjectConversations } from '../hooks/useProjectConversations'
import { lastLineWords, whereLine, type ProjectConversationRow } from '../hooks/projectConversationRows'
import { MyAgentConversations, NO_AGENT_CONVERSATIONS, useMyAgentConversations } from './agentConversations/MyAgentConversations'

type Filter = 'mine' | 'agents'

export const MINE_WORDS = 'Only your own conversations. Other people’s aren’t listed here.'
export { NO_AGENT_CONVERSATIONS }

/**
 * A project's Conversations tab (collaboration, *Screens*; polish round 1, g2-future z3): every conversation the person
 * is in that is homed in the project, newest first, the same list as the Conversations panel shows for the project. A two-way switch: *My conversations* and *My
 * agent conversations* (those on the person's behalf, with how many need a look). Each row opens the conversation in
 * the chat panel from its own home's list; an agent conversation is homed in this project.
 */
export function ProjectConversationsTab({ place, project }: { place: Place; project: { id: string; name: string } }) {
  const dock = useDock()
  useStartFromAddress(canvasPlaceOf(place.basePath))
  const [filter, setFilter] = useState<Filter>('mine')
  const { rows, loaded, failed, stale } = useProjectConversations(project.id)
  const openId = conversationParamOf(useLocation().search)
  const navigate = useNavigate()
  const { data: me } = useAuth()
  const agents = useMyAgentConversations(project.id)
  // Opened from its own home's list, as the Chat page opens a row: in the chat panel when there is one.
  const openRow = (c: ProjectConversationRow) => {
    const basePath = basePathOf(c.place)
    if (dock) dock.openConversation(c.id, basePath)
    else navigate(threadPath(basePath, c.id))
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto" data-testid="project-conversations">
      <div className="mx-auto w-full max-w-3xl px-4 pb-6 pt-4 lg:px-6 lg:pt-5">
        <h1 className="hidden text-h1 font-medium text-text-primary lg:block">Conversations</h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 lg:mt-4">
          <SegmentedControl
            kind="tabs" label="Which conversations" value={filter} onChange={setFilter}
            options={[{ value: 'mine', label: 'My conversations' }, { value: 'agents', label: <>My agent conversations{agents.needLook > 0 && <span className="font-medium tabular-nums"> · {agents.needLook}</span>}</> }]}
          />
          <span aria-hidden className="flex-1" />
          {dock && (
            <button
              type="button"
              onClick={() => dock.startNew(canvasPlaceOf(place.basePath))}
              className={`hidden items-center gap-1.5 rounded-lg px-3 py-1.5 text-small font-medium lg:flex ${BUTTON_SECONDARY}`}
            >
              <Plus size={14} aria-hidden /> New conversation
            </button>
          )}
        </div>
        {filter === 'agents' ? (
          <MyAgentConversations
            list={agents} openId={openId}
            onOpen={(id) => { if (dock) dock.openConversation(id, place.basePath); else navigate(threadPath(place.basePath, id)) }}
          />
        ) : (
          <>
            <p className="mt-3 text-small text-text-secondary">{MINE_WORDS}</p>
            <div className="mt-2">
              {failed}
              {!failed && !loaded && <p className="px-3 py-6 text-small text-text-muted">Loading…</p>}
              {!failed && loaded && rows.length === 0 && (
                <p data-testid="project-conversations-empty" className="px-3 py-6 text-small text-text-muted">
                  No conversations of yours in {project.name} yet.
                </p>
              )}
              {!failed && rows.length > 0 && (
                <ul aria-label={`Conversations in ${project.name}`} className="divide-y divide-border-subtle">
                  {rows.map((c) => <Row key={c.id} c={c} project={project} open={c.id === openId} onOpen={() => openRow(c)} myId={me?.id ?? null} />)}
                </ul>
              )}
              {stale}
            </div>
            {!failed && <ArchivedConversations home="PROJECT" projectId={project.id} hrefOf={(id) => threadPath(place.basePath, id)} />}
          </>
        )}
      </div>
    </div>
  )
}

function Row({ c, project, open, onOpen, myId }: { c: ProjectConversationRow; project: { id: string; name: string }; open: boolean; onOpen: () => void; myId: string | null }) {
  const last = lastLineWords(c, myId)
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        data-testid="project-conversation-row"
        data-id={c.id}
        aria-current={open ? 'page' : undefined}
        className={`flex w-full items-start gap-3 rounded-lg px-3 py-3 text-left ${FOCUS_RING_INSET} ${open ? ROW_CHOSEN : ROW_ITEM}`}
      >
        {/* One width for one face or two overlapped, so every row's words start in line. */}
        <span className="flex w-14 shrink-0">
          {c.members && c.members.others.length > 0
            ? <ConversationPicture others={c.members.others} />
            : <InboxFace conversation={c} showPlace={false} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={`min-w-0 flex-1 truncate text-body text-text-primary ${c.unread > 0 ? 'font-medium' : ''}`}>{c.title || 'New conversation'}</span>
            <span className="shrink-0 text-small text-text-muted">{rowTime(c.lastMessageAt)}</span>
          </span>
          <span className="block truncate text-small text-text-muted">{whereLine(c, project)}</span>
          {last && <span className="block truncate text-small text-text-secondary">{last}</span>}
        </span>
      </button>
    </li>
  )
}
