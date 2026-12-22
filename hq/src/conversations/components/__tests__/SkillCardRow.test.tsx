// @vitest-environment jsdom
/** A skill card in a thread whose own read failed: one line, as the card is, never a block in place of a page. */
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { READ_FAILURES } from '../../../shared/testing/readFailures'

const h = vi.hoisted(() => ({ query: {} as Record<string, unknown> }))
vi.mock('wasp/client/operations', () => ({
  useQuery: () => h.query, useAction: () => vi.fn(),
  acceptSkillProposal: 'x', aimSkillProposal: 'x', getSkillDraftCard: 'x', getSkillProposal: 'x', publishAssetDraft: 'x',
  publishPlaceSkillDraft: 'x', rejectSkillProposal: 'x',
}))

import { SkillCardRow } from '../SkillCardRow'

afterEach(cleanup)
const cards = [
  ['a proposed skill', { kind: 'proposal', proposalId: 'p1' }, 'The skill proposal could not be read.', 'A skill was proposed here.'],
  ['a draft', { kind: 'draft', name: 'code-review', revision: 2, draft: { kind: 'asset', id: 'a1' } }, 'The draft of code-review could not be read.', 'A draft of code-review was changed here.'],
] as const

describe.each(cards)('%s whose read failed @SC-1930', (_card, card, unread, unavailable) => {
  it.each(READ_FAILURES)('after %s', (_name, error, _words, canRetry) => {
    const refetch = vi.fn()
    h.query = { data: undefined, error, dataUpdatedAt: 0, refetch }
    const { container } = render(<SkillCardRow card={card as never} />)
    expect(container.textContent).toContain(canRetry ? unread : unavailable)
    if (!canRetry) return expect(screen.queryByRole('button')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refetch).toHaveBeenCalledOnce()
    // The line of a meta row, not the centred block with a title.
    expect(container.querySelector('p.font-medium, h2, h3')).toBeNull()
  })
})
