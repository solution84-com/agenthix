// @vitest-environment jsdom
/**
 * The right panel opens only when asked, is remembered, and never fills itself (polish round 1, F3, plan 2.1): on load
 * it shows what the person left on this device (on a wide window), or nothing; an address naming a conversation opens
 * it; hidden, the address names none. Chat with nothing open says so.
 */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'

const h = vi.hoisted(() => ({ threadMounts: 0, width: 'wide' as 'wide' | 'medium' }))
vi.mock('../useConversationInbox', async () => (await import('./dockFakes')).inboxModule)
vi.mock('../useMarkShownRead', async () => (await import('./dockFakes')).markModule)
vi.mock('../RailYou', () => ({ RailYou: () => null }))
vi.mock('../../shared/layouts/ShellPanelButtons', () => ({ ShellPanelButtons: () => null }))
vi.mock('../../shared/components/AppSidebar', () => ({ AppSidebar: () => <nav data-testid="sidebar" /> }))
vi.mock('../../shared/layouts/MobileHeader', () => ({ MobileHeader: () => null }))
vi.mock('../../shared/layouts/ShellPanelHost', () => ({ ShellPanelHost: () => null }))
vi.mock('../../shared/layouts/ShellNotices', () => ({ ShellNotices: () => null }))
vi.mock('../../shared/layouts/VoiceBar', () => ({ VoiceBar: () => null }))
vi.mock('../../shared/hooks/useIsMobile', () => ({ useIsMobile: () => false }))
vi.mock('../useDockWidth', () => ({ useDockWidth: () => h.width }))
vi.mock('../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: ({ name }: { name: string }) => <span data-testid="avatar">{name}</span> }))
vi.mock('../../conversations/components/ConversationThread', () => ({
  ConversationThread: ({ conversationId, onDeleted }: { conversationId: string; onDeleted?: () => void }) => {
    const [instance] = React.useState(() => ++h.threadMounts)
    return <div data-testid="thread" data-id={conversationId} data-instance={instance}><button onClick={onDeleted}>delete it</button></div>
  },
}))
vi.mock('../../conversations/components/NewConversationBox', () => ({
  NewConversationBox: ({ home, projectId }: { home: string; projectId?: string }) => <div data-testid="new-box" data-home={home} data-project={projectId ?? ''} />,
}))
vi.mock('wasp/client/auth', () => ({ useAuth: () => ({ data: { id: 'me' } }) }))
vi.mock('wasp/client/operations', () => {
  const getConversation = async () => null
  const getProjects = async () => []
  const getPins = async () => []
  const getPanelList = async () => null
  const getProjectByKey = async () => null
  const projects = [
    { id: 'p1', key: 'AGX', name: 'Agenthix', isMember: true, personalOwnerId: null },
    { id: 'p2', key: 'FIN', name: 'Finance', isMember: true, personalOwnerId: null },
    { id: 'p3', key: 'KAD', name: 'Kadenzi', isMember: true, personalOwnerId: null },
    { id: 'p4', key: 'OPEN', name: 'Not mine', isMember: false, personalOwnerId: null },
  ]
  return {
    useAction: (fn: unknown) => fn, archiveConversation: async () => undefined, markConversationRead: async () => undefined, reopenConversation: async () => undefined,
    getFeatures: 'getFeatures', getDemoInfo: 'getDemoInfo', getProject: 'getProject', getTask: 'getTask',
    getConversationAgentChoices: 'getConversationAgentChoices', getStartDefaults: 'getStartDefaults',
    getConversation, getProjects, getPins, getPanelList, getProjectByKey,
    useQuery: (fn: unknown, args: Record<string, string> | undefined, opts?: { enabled?: boolean }) => {
      if (opts?.enabled === false) return { data: undefined }
      if (fn === getConversation) return { data: { id: args!.conversationId, home: 'PERSON', projectId: null, taskId: null, title: `Talk ${args!.conversationId}` } }
      if (fn === getProjects) return { data: projects }
      if (fn === getPins) return { data: [{ kind: 'PROJECT', itemId: 'p1' }] }
      if (fn === getPanelList) return { data: { recent: [{ id: 'p2' }] } }
      return { data: undefined }
    },
  }
})

import { renderDataRouter } from './dockHarness'
import { pressRail } from './dockPanelHelpers'
import { resetFake } from './dockFakes'

const dock = () => screen.getByTestId('dock')

beforeEach(() => {
  localStorage.clear()
  resetFake()
  h.threadMounts = 0
  h.width = 'wide'
})
afterEach(cleanup)

describe('the panel opens only when asked, and is remembered (F3) @SC-2525', () => {
  it('a first load shows nothing: no conversation, no draft, the address alone', async () => {
    const { here } = renderDataRouter('/projects')
    expect(dock().dataset.position).toBe('collapsed')
    expect(screen.queryByTestId('thread')).toBeNull()
    expect(screen.queryByTestId('dock-draft')).toBeNull()
    await waitFor(() => expect(here()).toBe('/projects'))
  })

  it('Chat with nothing open says so, and offers the list and a new one; it never fills itself', () => {
    renderDataRouter('/projects')
    pressRail('Chat')
    expect(screen.getByTestId('dock-chat-empty').textContent).toContain('No conversation is open.')
    fireEvent.click(within(screen.getByTestId('dock-chat-empty')).getByRole('button', { name: 'Conversations' }))
    expect(dock().dataset.view).toBe('list')
  })

  it('comes back on the next load as it was left: shown, the view, the conversation', async () => {
    const first = renderDataRouter('/projects?c=c1')
    pressRail('Conversations')
    first.unmount()
    const { here } = renderDataRouter('/tasks')
    expect(dock().dataset.position).toBe('docked')
    expect(dock().dataset.view).toBe('list')
    pressRail('Chat')
    await waitFor(() => expect(here()).toBe('/tasks?c=c1'))
    expect(screen.getByTestId('thread').getAttribute('data-id')).toBe('c1')
  })

  it('hidden, it stays hidden on the next load, and the address names no conversation', async () => {
    const first = renderDataRouter('/projects?c=c1')
    pressRail('Chat')
    await waitFor(() => expect(first.here()).toBe('/projects'))
    first.unmount()
    const { here } = renderDataRouter('/projects')
    expect(dock().dataset.position).toBe('collapsed')
    await waitFor(() => expect(here()).toBe('/projects'))
    pressRail('Chat')
    await waitFor(() => expect(here()).toBe('/projects?c=c1'))
  })

  it('on a medium window it starts hidden, since it would cover the page; giving way is not remembered', () => {
    const first = renderDataRouter('/projects?c=c1')
    first.unmount()
    h.width = 'medium'
    renderDataRouter('/projects')
    expect(dock().dataset.position).toBe('collapsed')
    cleanup()
    h.width = 'wide'
    renderDataRouter('/projects')
    expect(dock().dataset.position).toBe('docked')
  })

  it('a deleted conversation leaves Chat for the list, and is not brought back @SC-1030', async () => {
    const { here } = renderDataRouter('/projects?c=c1')
    fireEvent.click(screen.getByRole('button', { name: 'delete it' }))
    await waitFor(() => expect(here()).toBe('/projects'))
    expect(dock().dataset.view).toBe('list')
    cleanup()
    renderDataRouter('/projects')
    pressRail('Chat')
    expect(screen.queryByTestId('thread')).toBeNull()
  })
})
