import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {}, HttpError: class extends Error {} }))
vi.mock('../fileState', () => ({ fileNow: async () => ({ state: 'unreachable' }), fileStateDeps: {} }))

import { clearComments, type CommentClearingDeps } from '../clearing'
import { placeFile } from './fixtures'

const now = new Date('2026-12-30T00:00:00Z')

function deps(states: Record<string, 'missing' | 'ready' | 'unreachable'>) {
  const removed: string[] = []
  const cleared: string[] = []
  let resolvedBefore: Date | null = null
  const d: CommentClearingDeps = {
    async deleteResolvedBefore(before) { resolvedBefore = before; return 2 },
    async missingBefore() { return Object.keys(states).map(id => ({ id, file: placeFile('store', `${id}.md`) })) },
    async fileNow(file) {
      const id = ('path' in file ? file.path : '').replace('.md', '')
      return states[id] === 'ready' ? { state: 'ready', fingerprint: null, version: null } : { state: states[id] } as never
    },
    async remove(id) { removed.push(id); return true },
    async clearMark(id) { cleared.push(id) },
  }
  return { d, removed, cleared, resolvedBefore: () => resolvedBefore }
}

describe('clearing comments (section 5) @SC-2254', () => {
  it('removes resolved comments 30 days after they were resolved @SC-2256', async () => {
    const { d, resolvedBefore } = deps({})
    expect(await clearComments(now, d)).toBe(2)
    expect(resolvedBefore()?.toISOString()).toBe('2026-11-30T00:00:00.000Z')
  })

  it('removes a missing file\'s comments only when the site confirms it is still gone; a back file clears its mark; a silent site removes nothing', async () => {
    const { d, removed, cleared } = deps({ gone: 'missing', back: 'ready', silent: 'unreachable' })
    expect(await clearComments(now, d)).toBe(3)
    expect(removed).toEqual(['gone'])
    expect(cleared).toEqual(['back'])
  })
})
