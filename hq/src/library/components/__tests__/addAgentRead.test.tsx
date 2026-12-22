// @vitest-environment jsdom
/** Add to agents says when the agent could not be read, in place of a form whose button stays off. */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'

const h = vi.hoisted(() => ({ query: {} as Record<string, unknown> }))
vi.mock('wasp/client/operations', () => ({
  getAgentTemplates: 'getAgentTemplates', applyAgentTemplate: 'applyAgentTemplate', useAction: () => vi.fn(),
  useQuery: () => ({ data: undefined, error: null, dataUpdatedAt: Date.now(), refetch: vi.fn(), ...h.query }),
}))

import { AddAgentDialog } from '../AddAgentDialog'
import { READ_FAILURES } from '../../../shared/testing/readFailures'

afterEach(cleanup)

describe('Add to agents when the agent cannot be read @SC-1929', () => {
  it.each(READ_FAILURES)('%s', (_, error, words, again) => {
    h.query = { error }
    render(<AddAgentDialog templateId="t1" onClose={vi.fn()} />)
    expect(screen.queryByLabelText('Handle')).toBeNull()
    expect(screen.getByRole('status').textContent).toContain(words)
    expect(!!screen.queryByRole('button', { name: 'Try again' })).toBe(again)
  })
})
