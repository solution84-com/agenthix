// @vitest-environment jsdom
/** *Save to the task* (tasks.md T18): in a task's conversation, a message goes in the task's comment box, and nothing is posted. */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import type { ConversationMessageView } from '../../../shared/conversations/protocol'

const h = vi.hoisted(() => ({ addTaskComment: vi.fn(), getTask: vi.fn() }))
vi.mock('wasp/client/operations', () => ({
  useQuery: () => ({ data: undefined, error: null, isLoading: false }),
  getAnswerFacts: 'getAnswerFacts', getTask: h.getTask, getOperationResult: 'getOperationResult', speakAnswer: vi.fn(),
  addTaskComment: h.addTaskComment,
}))
vi.mock('../../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))
vi.mock('../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))

import { TurnBlockView } from '../TurnBlock'
import { PersonBubble } from '../MessageItem'
import { saveToTask } from '../SaveToTask'
import { useCommentDraft } from '../../../projects/commentDraft'

afterEach(() => { cleanup(); h.addTaskComment.mockReset(); h.getTask.mockReset() })

const agent = { id: 'a1', name: 'Writer', handle: 'writer', avatarUrl: null }
function msg(kind: string, role: string, body: unknown): ConversationMessageView {
  return {
    id: `m-${role}`, seq: 1, clientMessageId: null, role, authorId: role === 'PERSON' ? 'u1' : null, agentId: role === 'AGENT' ? 'a1' : null, kind, body,
    spoken: false, interrupted: false, operationId: null, turnId: 't1', queueState: null, createdAt: '2026-11-05T18:10:00.000Z',
  } as ConversationMessageView
}

describe('Save to the task @SC-1935 @SC-2457', () => {
  it("is under the agent's answer in a task's conversation, and saves its words", async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    const answer = msg('TEXT', 'AGENT', { text: 'Use the tone of the About page.' })
    render(<MemoryRouter><TurnBlockView block={{ cards: [], words: [answer], set: [] } as never} agent={agent} work={{ conversationId: 'c1', myId: 'u1', saveToTask: save }} /></MemoryRouter>)
    fireEvent.click(screen.getByRole('button', { name: 'Save to the task' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith('Use the tone of the About page.'))
  })

  it('is not offered outside a task\'s conversation', () => {
    const answer = msg('TEXT', 'AGENT', { text: 'Hello.' })
    render(<MemoryRouter><TurnBlockView block={{ cards: [], words: [answer], set: [] } as never} agent={agent} work={{ conversationId: 'c1', myId: 'u1' }} /></MemoryRouter>)
    expect(screen.queryByRole('button', { name: 'Save to the task' })).toBeNull()
  })

  it("is under the person's own message too", async () => {
    const save = vi.fn().mockResolvedValue(undefined)
    render(<PersonBubble message={msg('TEXT', 'PERSON', { text: 'No prices on the home page.' }) as never} onSaveToTask={save} />)
    fireEvent.click(screen.getByRole('button', { name: 'Save to the task' }))
    await waitFor(() => expect(save).toHaveBeenCalledWith('No prices on the home page.'))
  })

  it('puts the words in the comment box, after what is there, and opens it: nothing is posted', async () => {
    const draftOf = () => {
      let draft = ''
      const Box = () => { [draft] = useCommentDraft('task-1'); return null }
      render(<Box />)
      return draft
    }
    const push = vi.fn()
    const clear = vi.fn()
    const open = vi.fn()
    h.getTask.mockResolvedValue({ number: 4, project: { key: 'SHOP' } })
    await saveToTask('task-1', push, clear, open)(' Keep it short. ')
    expect(open).toHaveBeenCalledWith('/tasks/SHOP-4?tab=comments')
    expect(clear).toHaveBeenCalledWith('save-to-task')
    await saveToTask('task-1', push, clear, open)('No prices.')
    expect(draftOf()).toBe('Keep it short.\n\nNo prices.')

    h.getTask.mockRejectedValueOnce(new Error('HQ did not answer.'))
    await expect(saveToTask('task-1', push, clear, open)('Again')).rejects.toThrow()
    expect(push).toHaveBeenCalledWith(expect.objectContaining({
      key: 'save-to-task', text: expect.stringMatching(/^It is in the task's comment box, and the task could not be opened/), retry: expect.any(Function),
    }))
    // Trying again opens it, and puts nothing in twice.
    push.mock.calls[0]![0].retry()
    await waitFor(() => expect(open).toHaveBeenCalledTimes(3))
    expect(draftOf()).toBe('Keep it short.\n\nNo prices.\n\nAgain')
    expect(h.addTaskComment).not.toHaveBeenCalled()
  })
})
