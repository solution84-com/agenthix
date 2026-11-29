// @vitest-environment jsdom
/** Acts on someone else's run, recorded in the conversation (collaboration, someone else's run): named from the id. */
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { formatTime } from '@agenthix/ui/sessions'
import type { ConversationMessageView } from '../../../shared/conversations/protocol'

const h = vi.hoisted(() => ({ results: {} as Record<string, { data?: unknown; error?: unknown }>, calls: [] as [string, unknown][] }))
vi.mock('wasp/client/operations', () => ({
  useQuery: (q: string, args: unknown) => { h.calls.push([q, args]); return args === undefined ? { data: undefined } : h.results[q] ?? { data: undefined } },
  useAction: () => vi.fn(),
  getConversation: 'getConversation', getConversationMembers: 'getConversationMembers', getProjectMembers: 'getProjectMembers',
  getUserSettings: 'getUserSettings', getConversationPlaces: 'getConversationPlaces', getCopyPlaces: 'getCopyPlaces',
}))
vi.mock('../../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))

import { MessageItem } from '../MessageItem'
import { runActOf, runActWords, personNamed, A_TEAMMATE } from '../runActWords'

const at = '2026-11-27T10:42:00.000Z'
function notice(body: Record<string, unknown>): ConversationMessageView {
  return {
    id: 'n1', seq: 1, clientMessageId: null, role: 'PLATFORM', authorId: null, agentId: null, kind: 'NOTICE', body,
    spoken: false, interrupted: false, operationId: null, turnId: null, queueState: null, createdAt: at,
  } as ConversationMessageView
}
const work = { conversationId: 'c1', myId: 'sam', people: [] }
const taskView = { data: { id: 'c1', home: 'TASK', taskId: 't1', projectId: 'p1' } }
const projectPeople = { data: [{ userId: 'mia', person: { name: 'Mia' } }, { userId: 'leo', person: { name: 'Former member' } }] }

beforeEach(() => { h.results = {}; h.calls = [] })
afterEach(cleanup)

describe('the words of an act line', () => {
  it('reads an act only from a body that is one', () => {
    expect(runActOf({ text: 'x' })).toBeNull()
    expect(runActOf({ text: 'x', runAct: { act: 'nudged', byUserId: 'u', at } })).toBeNull()
    expect(runActOf({ text: 'x', runAct: { act: 'steered', byUserId: 'u', at, runId: 'r', messageId: 'm1' } })?.act).toBe('steered')
    expect(runActOf({ text: 'x', runAct: { act: 'stopped', at } })).toBeNull()
    expect(runActOf({ text: 'x', runAct: { act: 'approved', byUserId: 'u', at, runId: 'r' } })?.act).toBe('approved')
  })

  it('names the act, a task run’s and a worker’s', () => {
    expect(runActWords({ act: 'stopped' }, 'Mia')).toBe('Mia stopped the run')
    expect(runActWords({ act: 'stopped', operationId: 'o1' }, 'Mia')).toBe('Mia stopped this work')
    expect(runActWords({ act: 'approved' }, 'You')).toBe("You approved the run's request")
    expect(runActWords({ act: 'denied' }, 'Sam')).toBe("Sam denied the run's request")
    expect(runActWords({ act: 'steered' }, 'You')).toBe('You steered')
  })

  it('names the viewer You, a known person by name, an unknown one as a teammate, and nobody while still reading', () => {
    const names = new Map([['mia', 'Mia']])
    expect(personNamed('sam', 'sam', null)).toBe('You')
    expect(personNamed('mia', 'sam', names)).toBe('Mia')
    expect(personNamed('zed', 'sam', names)).toBe(A_TEAMMATE)
    expect(personNamed('mia', 'sam', null)).toBeNull()
  })
})

describe('an act line in a task’s conversation', () => {
  it('names who stopped the run from the project’s members, with the time', () => {
    h.results = { getConversation: taskView, getProjectMembers: projectPeople }
    render(<MessageItem message={notice({ text: 'The run was stopped.', runAct: { act: 'stopped', byUserId: 'mia', runId: 'r1', at } })} agent={null} work={work} />)
    expect(screen.getByTestId('run-act-line').textContent).toBe(`Mia stopped the run · ${formatTime(at)}`)
    expect(h.calls).toContainEqual(['getProjectMembers', { projectId: 'p1' }])
    // A task's conversation has no members of its own to ask for.
    expect(h.calls.filter(([q, a]) => q === 'getConversationMembers' && a !== undefined)).toEqual([])
  })

  it('says You for the viewer’s own approval', () => {
    h.results = { getConversation: taskView, getProjectMembers: projectPeople }
    render(<MessageItem message={notice({ text: "The run's request was approved.", runAct: { act: 'approved', byUserId: 'sam', runId: 'r1', at } })} agent={null} work={work} />)
    expect(screen.getByTestId('run-act-line').textContent).toBe(`You approved the run's request · ${formatTime(at)}`)
  })

  it('shows an erased person as the product names them, and one no read names as a teammate', () => {
    h.results = { getConversation: taskView, getProjectMembers: projectPeople }
    render(<>
      <MessageItem message={notice({ text: "The run's request was denied.", runAct: { act: 'denied', byUserId: 'leo', runId: 'r1', at } })} agent={null} work={work} />
      <MessageItem message={notice({ text: 'The run was stopped.', runAct: { act: 'stopped', byUserId: 'gone', runId: 'r2', at } })} agent={null} work={work} />
    </>)
    const lines = screen.getAllByTestId('run-act-line').map(l => l.textContent)
    expect(lines[0]).toBe(`Former member denied the run's request · ${formatTime(at)}`)
    expect(lines[1]).toBe(`A teammate stopped the run · ${formatTime(at)}`)
  })

  it('says hq’s own words, never a guessed name, while the names cannot be read', () => {
    h.results = { getConversation: taskView, getProjectMembers: { error: new Error('HQ did not answer') } }
    render(<MessageItem message={notice({ text: 'The run was stopped.', runAct: { act: 'stopped', byUserId: 'mia', runId: 'r1', at } })} agent={null} work={work} />)
    expect(screen.getByTestId('run-act-line').textContent).toBe(`The run was stopped · ${formatTime(at)}`)
  })
})

describe('someone else’s worker stopped, in a shared conversation', () => {
  it('names who stopped it from the conversation’s members', () => {
    h.results = {
      getConversation: { data: { id: 'c1', home: 'PROJECT', taskId: null, projectId: 'p1' } },
      getConversationMembers: { data: { members: [{ kind: 'person', whoId: 'mia', name: 'Mia' }, { kind: 'agent', whoId: 'k', name: 'Kernel' }] } },
    }
    render(<MessageItem message={notice({ text: 'This work was stopped.', runAct: { act: 'stopped', byUserId: 'mia', operationId: 'o1', at } })} agent={null} work={work} />)
    expect(screen.getByTestId('run-act-line').textContent).toBe(`Mia stopped this work · ${formatTime(at)}`)
    expect(h.calls.filter(([q, a]) => q === 'getProjectMembers' && a !== undefined)).toEqual([])
  })

  it('leaves every other notice a quiet line of its own words', () => {
    render(<MessageItem message={notice({ text: "Kernel now answers on the organisation's models, since Mia can read this." })} agent={null} work={work} />)
    expect(screen.queryByTestId('run-act-line')).toBeNull()
    expect(screen.getByText("Kernel now answers on the organisation's models, since Mia can read this.")).toBeTruthy()
  })
})

describe('what hq names since 1.9', () => {
  it('names someone the reads of people no longer hold from the view’s `named` people, never "A teammate"', () => {
    h.results = {
      getConversation: { data: { id: 'c1', home: 'PROJECT', taskId: null, projectId: 'p1', named: [{ id: 'leo', name: 'Former member', avatarUrl: null }] } },
      getConversationMembers: { data: { members: [{ kind: 'person', whoId: 'mia', name: 'Mia' }] } },
    }
    render(<MessageItem message={notice({ text: 'This work was stopped.', runAct: { act: 'stopped', byUserId: 'leo', operationId: 'o1', at } })} agent={null} work={work} />)
    expect(screen.getByTestId('run-act-line').textContent).toBe(`Former member stopped this work · ${formatTime(at)}`)
  })

  it('says what was approved or denied where hq gives it, in the request card’s words', () => {
    expect(runActWords({ act: 'approved', what: 'fetch a web page and run one command' }, 'Sam')).toBe('Sam approved the request to fetch a web page and run one command')
    expect(runActWords({ act: 'denied', what: 'install stripe-mock' }, 'You')).toBe('You denied the request to install stripe-mock')
    expect(runActWords({ act: 'approved', what: '  ' }, 'Sam')).toBe("Sam approved the run's request")
    expect(runActOf({ text: 'x', runAct: { act: 'approved', byUserId: 'u', at, what: 42 } })?.what).toBeUndefined()
    h.results = { getConversation: taskView, getProjectMembers: projectPeople }
    render(<MessageItem message={notice({ text: "The run's request was approved.", runAct: { act: 'approved', byUserId: 'mia', runId: 'r1', at, what: 'install stripe-mock' } })} agent={null} work={work} />)
    expect(screen.getByTestId('run-act-line').textContent).toBe(`Mia approved the request to install stripe-mock · ${formatTime(at)}`)
  })
})
