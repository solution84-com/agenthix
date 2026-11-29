/** The lead's turn reads the comments a person's message carried, from the message's own copy (the agent's side, 1). */
import { describe, expect, it } from 'vitest'
import type { ConversationMessageView } from '../../shared/conversations/protocol'
import { asLead } from '../../conversations/coordinator/context'

const copy = {
  id: '20261124T091502114Z-a1b2c3d4', on: '"pricing.md" in Storefront (files/plans/pricing.md)',
  file: { loc: { ownerType: 'project', ownerId: 'p', workspaceId: null, taskId: null }, path: 'plans/pricing.md' },
  sourcePlace: 'project:p', by: { id: 'sam', name: 'Sam' }, says: 'Should next day be the default?',
  part: { kind: 'block', lines: [14, 14], text: 'Next day delivery · the default' }, fingerprint: null, replies: [], earlier: 0,
}

const message = (body: Record<string, unknown>) => ({
  id: 'm1', seq: 1, clientMessageId: 'c', role: 'PERSON', authorId: 'sam', agentId: null, kind: 'TEXT', body,
  spoken: false, interrupted: false, withdrawn: null, encouragement: null, operationId: null, turnId: 't', queueState: null,
  createdAt: new Date().toISOString(),
}) as unknown as ConversationMessageView

describe("a person's message with comments, as the lead reads it @SC-2258", () => {
  it('carries each comment, its part as file text and its words as its author\'s', () => {
    const lead = asLead(message({ text: 'Please fix these', comments: [{ id: copy.id }], commentCopies: [copy] }))
    const content = (lead as { content: string }).content
    expect(content).toContain('Please fix these')
    expect(content).toContain('Comment 1 of 1')
    expect(content).toContain('file text "Next day delivery · the default"')
    expect(content).toContain('Sam says: Should next day be the default?')
  })

  it('reads a message with no copy as before', () => {
    expect((asLead(message({ text: 'hello' })) as { content: string }).content).toBe('hello')
  })
})
