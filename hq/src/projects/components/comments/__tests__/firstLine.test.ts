import { describe, expect, it } from 'vitest'
import { firstLine } from '../firstLine'

describe('firstLine @SC-2458', () => {
  it('is the first line with words in it, without its Markdown marks', () => {
    expect(firstLine('\n\n## **Two options**\nThe first')).toBe('Two options')
    expect(firstLine('> a quote')).toBe('a quote')
  })

  it('is null where there are none', () => {
    expect(firstLine('\n---\n')).toBeNull()
    expect(firstLine(null)).toBeNull()
  })
})
