import { describe, expect, it } from 'vitest'
import { parseAnswer, parseQuestion, webAddress, type AskArgs } from '../questionArgs'

const ask = (over: Partial<AskArgs> = {}) => parseQuestion({ question: 'Which plan?', why: 'The page waits for it.', ...over })
const options = [{ label: 'Keep it' }, { label: 'Drop it', detail: 'Nobody uses it' }]

describe('what a question may hold @SC-2657 @SC-2658', () => {
  it('takes a question alone, or with options and the one that is recommended', () => {
    expect(ask()).toMatchObject({ title: 'Which plan?', options: [], several: false, recommendedIds: [], neededBy: null, holdsUpWork: false })
    expect(ask({ options, recommended: [2], neededBy: '2027-01-31' })).toMatchObject({
      options: [{ id: '1', label: 'Keep it' }, { id: '2', label: 'Drop it', detail: 'Nobody uses it' }], several: false, recommendedIds: ['2'], neededBy: new Date('2027-01-31T00:00:00Z'),
    })
  })

  it('takes several recommendations only where they may choose several', () => {
    expect(ask({ options, several: true, recommended: [2, 1] })).toMatchObject({ several: true, recommendedIds: ['1', '2'] })
    expect(ask({ options, recommended: [1, 2] })).toEqual({ refusal: expect.stringMatching(/Recommend one option/) })
    expect(ask({ several: true })).toEqual({ refusal: expect.stringMatching(/with options/) })
  })

  it.each<[string, Partial<AskArgs>, RegExp]>([
    ['no question', { question: '  ' }, /question is empty/],
    ['no reason', { why: '' }, /why is empty/],
    ['one option', { options: [{ label: 'Yes' }], recommended: [1] }, /no choice/],
    ['no recommendation', { options }, /which option you recommend/],
    ['a recommendation of no option', { options, recommended: [3] }, /names no option/],
    ['a day that does not exist', { neededBy: '2027-02-30' }, /neededBy is a day/],
    ['a time for a day', { neededBy: 'tomorrow' }, /neededBy is a day/],
    ['work held up without saying how much', { holdsUpWork: true }, /how many minutes of work wait/],
    ['work held up and none held up', { holdsUpWork: false, heldUpMinutes: 60 }, /one or the other/],
    ['an address that is no web page', { askedAt: 'javascript:alert(1)' }, /web address/],
  ])('refuses %s', (_what, over, words) => {
    expect(ask(over)).toEqual({ refusal: expect.stringMatching(words) })
  })

  it('holds up work when it says how much waits', () => {
    expect(ask({ heldUpMinutes: 360 })).toMatchObject({ holdsUpWork: true, heldUpMinutes: 360 })
    expect(ask({ holdsUpWork: true, heldUpMinutes: 45 })).toMatchObject({ holdsUpWork: true, heldUpMinutes: 45 })
    expect(ask({ holdsUpWork: false })).toMatchObject({ holdsUpWork: false, heldUpMinutes: null })
  })

  it('opens web addresses only', () => {
    expect(webAddress('https://example.com/chat/1')).toBe('https://example.com/chat/1')
    for (const bad of ['file:///etc/passwd', 'data:text/html,x', 'chat', '']) expect(webAddress(bad), bad).toBeNull()
  })
})

describe('an answer @SC-2657', () => {
  const given = { options: [{ id: '1', label: 'Keep it' }, { id: '2', label: 'Drop it' }], several: false }
  it('is an option, an option with a note, or their own words', () => {
    expect(parseAnswer({ optionIds: ['1'] }, given)).toEqual({ optionIds: ['1'], text: null })
    expect(parseAnswer({ optionIds: ['1'], text: ' for now ' }, given)).toEqual({ optionIds: ['1'], text: 'for now' })
    expect(parseAnswer({ text: 'Neither' }, given)).toEqual({ optionIds: [], text: 'Neither' })
  })
  it('is never empty, and never an option it does not have', () => {
    expect(parseAnswer({ text: ' ' }, given)).toHaveProperty('refusal')
    expect(parseAnswer({ optionIds: ['3'] }, given)).toHaveProperty('refusal')
    expect(parseAnswer({ optionIds: '1' }, given)).toHaveProperty('refusal')
  })
  it('is more than one option only where the question lets them choose several, in the order asked', () => {
    expect(parseAnswer({ optionIds: ['2', '1'] }, given)).toEqual({ refusal: expect.stringMatching(/takes one option: give one/) })
    expect(parseAnswer({ optionIds: ['2', '1', '2'], text: 'soon' }, { ...given, several: true })).toEqual({ optionIds: ['1', '2'], text: 'soon' })
    expect(parseAnswer({ optionIds: ['1', '3'] }, { ...given, several: true })).toHaveProperty('refusal')
  })
})
