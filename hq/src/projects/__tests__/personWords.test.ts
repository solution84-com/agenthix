import { describe, expect, it } from 'vitest'
import { personWords } from '../personWords'

const names = new Map([['ada', 'Ada'], ['bo', 'Bo']])
const by = (userId: string | null, viaConnection: string | null = null) => ({ userId, viaConnection })

describe('who did it, in words @SC-2664', () => {
  it('is "You" for the reader and a name for anyone else', () => {
    expect(personWords(by('ada'), 'ada', names)).toBe('You')
    expect(personWords(by('bo'), 'ada', names)).toBe('Bo')
    expect(personWords(by('gone'), 'ada', names)).toBe('A removed person')
  })

  it('names the connection and its person, to that person too', () => {
    expect(personWords(by('ada', 'Claude Code'), 'ada', names)).toBe('Claude Code, for Ada')
    expect(personWords(by('ada', 'Claude Code'), 'bo', names)).toBe('Claude Code, for Ada')
    expect(personWords(by('gone', 'Claude Code'), 'bo', names)).toBe('Claude Code, for a removed person')
  })
})
