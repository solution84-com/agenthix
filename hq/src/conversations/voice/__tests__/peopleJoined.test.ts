/**
 * People joined (collaboration safeguards, sections 4 and 8): the voice recap, written while one person read, is
 * cleared, so whoever is left alone later never reads it; voice held now ends, so nothing it kept reaches the newcomer.
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', () => ({ prisma: {} }))
vi.mock('../service', () => ({ ENDED: { peopleJoined: 'p' }, endVoice: vi.fn() }))
vi.mock('../registry', () => ({ voiceSession: vi.fn() }))

import { voicePeopleJoined, type PeopleJoinedDeps } from '../peopleJoined'

function deps(holder: string | null, over: Partial<PeopleJoinedDeps> = {}): PeopleJoinedDeps {
  return { clearRecap: vi.fn(async () => undefined), holderOf: () => holder, endVoice: vi.fn(async () => undefined), ...over }
}

describe('voice when people join @SC-2287', () => {
  it('ends the voice held and clears the recap', async () => {
    const d = deps('leo')
    await voicePeopleJoined('c1', d)
    expect(d.endVoice).toHaveBeenCalledWith('c1', 'leo')
    expect(d.clearRecap).toHaveBeenCalledWith('c1')
  })

  it('clears the recap with no voice held', async () => {
    const d = deps(null)
    await voicePeopleJoined('c1', d)
    expect(d.endVoice).not.toHaveBeenCalled()
    expect(d.clearRecap).toHaveBeenCalledWith('c1')
  })

  it('still clears the recap when ending voice fails, and never throws', async () => {
    const d = deps('leo', { endVoice: vi.fn(async () => { throw new Error('db') }) })
    await expect(voicePeopleJoined('c1', d)).resolves.toBeUndefined()
    expect(d.clearRecap).toHaveBeenCalled()
  })
})
