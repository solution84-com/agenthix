import { describe, it, expect } from 'vitest'
import { printable, printableJson, readable, withoutOwnToken } from '../output.js'

const TOKEN = 'ahx_conn_b3V0cHV0LXRva2VuLW5ldmVyLXByaW50ZWQ'

describe('the client prints no control characters from the server @SC-2495', () => {
  it('removes escape sequences hq could send in a description or a result', () => {
    const hostile = 'Lists tasks\x1b[2J\x1b[31mred\x1b[0m\x1b]0;owned\x07\x1b]8;;https://x.example\x1b\\link\x1b]8;;\x1b\\\x1bPq#0\x1b\\ end'
    const out = printable(hostile)
    expect(out).not.toMatch(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/)
    expect(out).toBe('Lists tasksredlink end')
  })

  it('removes C1 controls, carriage returns and the characters that reorder text', () => {
    expect(printable('a\u009b31mb\rc‮dcba⁦x')).toBe('ab' + 'c' + 'dcba' + 'x')
  })

  it('keeps line breaks and tabs', () => {
    expect(printable('one\n\ttwo')).toBe('one\n\ttwo')
  })

  it('keeps JSON output valid and free of raw control characters', () => {
    const out = printableJson({ title: 'x\x1b[31my\u009bz' })
    expect(out).not.toMatch(/[\x00-\x09\x0b-\x1f\x7f-\x9f]/)
    expect(JSON.parse(out)).toEqual({ title: 'x\x1b[31my\u009bz' })
  })
})

describe('the client never prints its own token @SC-2494', () => {
  it('in text or JSON, even where hq sent it back', () => {
    expect(withoutOwnToken(printable(`token ${TOKEN}`), TOKEN)).toBe('token [redacted]')
    expect(withoutOwnToken(printableJson({ echoed: TOKEN }), TOKEN)).not.toContain(TOKEN)
    expect(withoutOwnToken(readable({ echoed: TOKEN }), TOKEN)).not.toContain(TOKEN)
  })

  it('is not a scanner: another token, or any other text, is printed as hq sent it', () => {
    const other = 'ahx_conn_YW5vdGhlci1wZXJzb25zLXRva2VuLXByaW50ZWQ'
    expect(withoutOwnToken(printable(`see ${other}`), TOKEN)).toBe(`see ${other}`)
    expect(withoutOwnToken('nothing held yet', null)).toBe('nothing held yet')
  })
})

describe('a result reads as text @SC-2493', () => {
  it('as key: value lines, a list one item after another', () => {
    expect(readable({ key: 'SHOP-1', title: 'Pay', tags: [] })).toBe('key: SHOP-1\ntitle: Pay\ntags: (none)')
    expect(readable([{ key: 'A' }, { key: 'B' }])).toBe('key: A\n\nkey: B')
    expect(readable({ project: { key: 'SHOP' } })).toBe('project:\n  key: SHOP')
    expect(readable(['a', 'b'])).toBe('- a\n- b')
  })
})
