// @vitest-environment jsdom
/** Every answer shows the model that wrote it (collaboration, *Which model answers*). */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import type { ConversationMessageView } from '../../../shared/conversations/protocol'

vi.mock('../../../shared/components/AuthedAgentAvatar', () => ({ AuthedAgentAvatar: () => null }))
vi.mock('../../../shared/components/MarkdownMessage', () => ({ MarkdownMessage: ({ content }: { content: string }) => <p>{content}</p> }))
vi.mock('wasp/client/operations', () => ({
  useQuery: () => ({ data: undefined }), useAction: () => vi.fn(),
  getUserSettings: 'getUserSettings', getConversationPlaces: 'getConversationPlaces', getCopyPlaces: 'getCopyPlaces',
}))

import { MessageItem } from '../MessageItem'
import { answerModelOf } from '../AnswerModel'

afterEach(cleanup)

const agent = { id: 'a1', name: 'Kernel', handle: 'kernel', avatarUrl: null }
const reply = (body: Record<string, unknown>, kind = 'TEXT') => ({
  id: 'm1', seq: 1, clientMessageId: null, role: 'AGENT', authorId: null, agentId: 'a1', kind, body,
  spoken: false, interrupted: false, operationId: null, turnId: 't1', queueState: null, createdAt: '2026-11-27T10:31:00.000Z',
}) as ConversationMessageView

describe('the model on an answer @SC-2291', () => {
  it('shows the model and its provider after the time, on the answer’s name line', () => {
    render(<MessageItem message={reply({ text: 'Done', model: 'Claude Sonnet 5 · via Anthropic' })} agent={agent} />)
    expect(screen.getByTestId('answer-model').textContent).toBe('Claude Sonnet 5 · via Anthropic')
  })

  it('shows it on a failed answer too', () => {
    render(<MessageItem message={reply({ reason: 'The model said it is busy.', model: 'DeepSeek V3.2 · via OpenRouter' }, 'FAILED')} agent={agent} />)
    expect(screen.getByTestId('answer-model').textContent).toBe('DeepSeek V3.2 · via OpenRouter')
  })

  it('shows none on an answer written before answers named their model', () => {
    render(<MessageItem message={reply({ text: 'Done' })} agent={agent} />)
    expect(screen.queryByTestId('answer-model')).toBeNull()
  })

  it('takes the last of a turn’s replies that names one, and ignores what is not words', () => {
    expect(answerModelOf([{ body: { model: 'A · via X' } }, { body: { text: 'x' } }])).toBe('A · via X')
    expect(answerModelOf([{ body: { model: 'A · via X' } }, { body: { model: 'B · via Y' } }])).toBe('B · via Y')
    expect(answerModelOf([{ body: { model: 3 } }, { body: { model: '  ' } }])).toBeNull()
  })
})
