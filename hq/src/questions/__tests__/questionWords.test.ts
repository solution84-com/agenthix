import { describe, expect, it } from 'vitest'
import type { QuestionView } from '../operations'
import { blocksWords, byDay, inOrder, outcomeWords, questionFacts, takesWords, timeNeeded, waitingWords } from '../questionWords'

const now = new Date(2026, 11, 25, 15)
const q = (over: Partial<QuestionView> = {}): QuestionView => ({
  id: 'q', title: 'Which plan?', why: 'It waits.', options: [], several: false, recommendedIds: [], estimateMinutes: null, neededBy: null, holdsUpWork: false, heldUpMinutes: null, askedAt: null,
  askedBy: 'You, via Codex', project: { key: 'SHOP', name: 'Shop' }, task: null, forMe: true, forName: 'avery', state: 'OPEN', answer: null, withdrawnReason: null, settledAt: null,
  mayUndo: false, closed: false, createdAt: '2026-12-24T00:00:00.000Z', ...over,
})

describe("a question's words @SC-2658", () => {
  it('says its day from today, and that it has passed', () => {
    expect(byDay('2026-12-25', now)).toBe('Today')
    expect(byDay('2026-12-28', now)).toMatch(/^Mon,? 28 Dec$/)
    expect(byDay('2026-12-24', now)).toMatch(/^Was needed by Thu,? 24 Dec$/)
  })
  it('puts only what is known on its line', () => {
    expect(questionFacts(q(), { project: true, now })).toBe('Shop')
    expect(questionFacts(q({ neededBy: '2026-12-25' }), { project: false, now })).toBe('Waiting for you · Today')
    expect(questionFacts(q({ forMe: false }), { project: false, now })).toBe('')
    expect([timeNeeded(5), timeNeeded(60)]).toEqual(['5 min', '1 h'])
  })
  it('has a badge for how much work waits, and none when no work does', () => {
    expect(blocksWords(q({ holdsUpWork: true, heldUpMinutes: 360 }))).toEqual({ shown: 'Blocks 6 h', said: 'Holding up about 6 hours of work' })
    expect(blocksWords(q({ holdsUpWork: true, heldUpMinutes: 61 }))).toEqual({ shown: 'Blocks 1 h 1 min', said: 'Holding up about 1 hour 1 minute of work' })
    expect(blocksWords(q({ holdsUpWork: true, heldUpMinutes: 1_000 }))?.shown).toBe('Blocks 17 h')
    expect(blocksWords(q({ holdsUpWork: true }))).toEqual({ shown: 'Blocks work', said: 'Holding up work' })
    // One that stopped holding up its task keeps its number.
    expect(blocksWords(q({ holdsUpWork: false, heldUpMinutes: 360 }))).toBeNull()
  })
  it('has a badge for how long the answer takes, where that is known', () => {
    expect(takesWords(q({ estimateMinutes: 5 }))).toEqual({ shown: 'Takes 5 min', said: 'About 5 minutes of your time' })
    expect(takesWords(q({ estimateMinutes: 120, forMe: false }))).toEqual({ shown: 'Takes 2 h', said: 'About 2 hours of their time' })
    expect(takesWords(q())).toBeNull()
  })
  it('adds up their time, and says when some give none', () => {
    expect(waitingWords([{ estimateMinutes: 5 }, { estimateMinutes: 7 }])).toBe('2 to answer · about 12 min')
    expect(waitingWords([{ estimateMinutes: 5 }, { estimateMinutes: null }])).toBe('2 to answer · 5 min or more')
    expect(waitingWords([{ estimateMinutes: null }])).toBe('1 to answer')
  })
  it('says what came of it, and who by', () => {
    expect(outcomeWords(q({ state: 'ANSWERED', answer: { optionIds: [], options: ['Keep it'], text: 'for now' } }))).toBe('You answered: Keep it. for now')
    expect(outcomeWords(q({ state: 'ANSWERED', answer: { optionIds: ['1', '3'], options: ['The menu, all of it', 'The map'], text: null } }))).toBe('You answered: The menu, all of it; The map')
    expect(outcomeWords(q({ state: 'DISMISSED', forMe: false }))).toBe('avery dismissed it.')
    expect(outcomeWords(q({ state: 'CLOSED', answer: { optionIds: [], options: [], text: 'Neither' } }))).toBe('Answered in chat: Neither')
    expect(outcomeWords(q({ forMe: false }))).toBe('Waiting for avery.')
  })
  it('orders by what holds up work, then the nearest day, then the oldest', () => {
    const list = [
      q({ id: 'new', createdAt: '2026-12-24T09:00:00.000Z' }), q({ id: 'old', createdAt: '2026-12-20T00:00:00.000Z' }),
      q({ id: 'dated', neededBy: '2026-12-30' }), q({ id: 'blocking', holdsUpWork: true }),
    ]
    expect(inOrder(list).map(x => x.id)).toEqual(['blocking', 'dated', 'old', 'new'])
  })
})
