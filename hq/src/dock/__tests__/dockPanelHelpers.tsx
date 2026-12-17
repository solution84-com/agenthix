/**
 * The panel's controls for the dock's tests: the right rail's views, and the conversation header's ⤢. The tests mock
 * the thread, so the mock draws `PanelMenu`, the real header tools with the real ⤢, where the thread's header is.
 */
import { fireEvent, screen, within } from '@testing-library/react'
import { ConversationHeaderTools } from '../../conversations/components/ConversationHeaderTools'
import { usePanelPlacement } from '../panelPlacement'

export function PanelMenu() {
  return <ConversationHeaderTools canDelete={false} onDelete={() => undefined} panel={usePanelPlacement()} />
}

/** A view's item on the right rail: Chat, Conversations or New conversation (its name may carry its mark's words). */
export const railItem = (name: 'Chat' | 'Conversations' | 'New conversation') =>
  within(screen.getByTestId('dock-bar')).getByRole('button', { name: new RegExp(`^${name}(,|$)`) })
export const pressRail = (name: 'Chat' | 'Conversations' | 'New conversation') => fireEvent.click(railItem(name))

export const isOpen = () => screen.getByTestId('dock').getAttribute('data-position') !== 'collapsed'

/** Chat's rail item: shows Chat, or hides the panel when Chat is the view shown. */
export const toggle = () => pressRail('Chat')

/** The conversation header's ⤢ and ⤡ (the list has its own, in its header). */
export const overThePage = () => fireEvent.click(within(screen.getByTestId('thread')).getByRole('button', { name: 'Maximise' }))
export const besideThePage = () => fireEvent.click(within(screen.getByTestId('thread')).getByRole('button', { name: 'Back beside the page' }))

/** Puts the panel in a state by what a person does: the rail's Chat, then ⤢ or ⤡. */
export function state(name: 'Minimised (⌘J)' | 'Beside the page' | 'Over the page') {
  const position = screen.getByTestId('dock').getAttribute('data-position')
  if (name === 'Minimised (⌘J)') { if (position !== 'collapsed') fireEvent.keyDown(window, { key: 'j', metaKey: true }); return }
  if (position === 'collapsed') toggle()
  const now = screen.getByTestId('dock').getAttribute('data-position')
  if (name === 'Over the page' && now !== 'expanded') overThePage()
  if (name === 'Beside the page' && now === 'expanded') besideThePage()
}
