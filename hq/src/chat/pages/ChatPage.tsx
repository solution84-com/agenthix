import { useEffect, useRef } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'
import { conversationsPageRedirect } from '../../places/placeSections'
import type { Place } from '../../places/placeTypes'
import { ChatLoading } from '../components/ChatLoading'
import { SPACE_PATH } from '../chatPlacePaths'
import { NewConversationsList } from '../../conversations/components/NewConversationsList'
import { useDock } from '../../dock/DockContext'
import { SPACE_REF } from '../../dock/startPlace'
import { withFull } from '../../dock/dockAddress'

/** Your space's conversations, a list of them; your space has its header above its sections. */
export function SpaceConversations({ place }: { place: Place }) {
  return <NewConversationsList place={place} header={null} home="PERSON" />
}

/**
 * `/chat`, the old Chat page, is no longer a second list of conversations (polish round 1, g2-archive-3 page 5): it
 * opens the one list, the right panel's. On a computer that is the list maximised over Home (`/?full=list`); on a phone
 * the list full screen, Home beneath it. Anything else the address carries (`?c=` a conversation, `?open=` a file) is
 * carried to Home, and `?agent=` starts a new conversation with that agent in your space. A tool's address here opens that section of your
 * space, as before.
 */
export function ChatPage() {
  const { search } = useLocation()
  const redirect = conversationsPageRedirect(search, SPACE_PATH)
  if (redirect) return <Navigate to={redirect} replace />
  return <OpensTheList search={search} />
}

/** What the old Chat page kept in its address: its search and filters, and `?agent=`, which starts a draft here. */
const OLD_LIST_PARAMS = ['q', 'unread', 'needs', 'project', 'with', 'agent', 'archived']

function OpensTheList({ search }: { search: string }) {
  const dock = useDock()
  const navigate = useNavigate()
  const done = useRef(false)
  useEffect(() => {
    if (!dock || done.current) return
    done.current = true
    const params = new URLSearchParams(search)
    const agent = params.get('agent')
    // The old list's own search and filters have nowhere to go; anything else (a conversation, a file opened over the
    // page) is carried to Home.
    for (const gone of OLD_LIST_PARAMS) params.delete(gone)
    const carried = params.toString()
    if (agent) {
      dock.startNew(SPACE_REF, agent)
      navigate(carried ? `/?${carried}` : '/', { replace: true })
    } else if (carried) {
      navigate(`/?${carried}`, { replace: true })
    } else {
      // On a phone too: there the list "maximised" is the panel full screen, and arriving so is not a move of the page
      // that hides it (polish round 2, R2.1 item 8: showing it and then going Home folded it away again).
      navigate(withFull({ pathname: '/', search: '' }, 'list'), { replace: true })
    }
  }, [dock, navigate, search])
  return <ChatLoading breadcrumbs={[{ label: 'Chat' }]} />
}
