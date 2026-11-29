/** Every artefact tool answers only an agent's run: anything else is refused before anything is read. */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))

import { ARTEFACT_TOOL_OPERATIONS } from '../toolOps'
import { capabilityWrites } from '../caller'

describe('the artefact tools for a caller that is not a run @SC-2248', () => {
  it.each(Object.entries(ARTEFACT_TOOL_OPERATIONS))('%s refuses before it reads anything', async (name, op) => {
    const ctx = { kind: 'connection', claims: { siteId: 's', sessionId: 'x' } } as never
    await expect(op(ctx, { runId: 'r' })).rejects.toMatchObject({ code: 'forbidden', message: `${name} is for an agent's run` })
  })
})

describe("whether a run may write its place's files (a read-only run's copy is refused) @SC-2273", () => {
  it('follows the site\'s read-only mount rule', () => {
    expect(capabilityWrites({ bypassed: false, allowedTools: [{ name: 'read_file', state: 'always' }], neverTools: [] })).toBe(false)
    expect(capabilityWrites({ bypassed: true, allowedTools: [], neverTools: [] })).toBe(true)
    expect(capabilityWrites({ bypassed: false, allowedTools: [{ name: 'write_file', state: 'ask' }], neverTools: [] })).toBe(true)
  })
})
