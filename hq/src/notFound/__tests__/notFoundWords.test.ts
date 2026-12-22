import { describe, expect, it } from 'vitest'
import { noRecord, notInLibrary, saysNotFound } from '../notFoundWords'

const answered = (statusCode?: number) => Object.assign(new Error('x'), { statusCode })

describe('what an address with nothing behind it says @SC-1937', () => {
  it('names a record by what the address calls it, and never repeats anything else from the address', () => {
    expect(noRecord('task', 'QR-2')).toEqual({
      title: 'There is no task QR-2 here',
      why: 'It may have been deleted, or you may not have access to its project.',
      way: { label: 'Go to your tasks', href: '/tasks' },
    })
    expect(noRecord('agent', '@writer').title).toBe('There is no agent @writer here')
    expect(noRecord('project', 'call 555 0100 to unlock').title).toBe('There is no such project here')
    expect(noRecord('site').title).toBe('There is no such site here')
  })

  it('reads a refusal and an ill-formed address as not there, and a read that failed as neither', () => {
    for (const status of [400, 403, 404]) expect(saysNotFound(answered(status))).toBe(true)
    for (const error of [answered(401), answered(500), answered(503), answered(), new TypeError('Failed to fetch'), null, undefined]) expect(saysNotFound(error)).toBe(false)
  })

  it('leaves a refusal in the Library to its own words', () => {
    expect(notInLibrary(answered(404))).toBe(true)
    expect(notInLibrary(answered(403))).toBe(false)
  })
})
