/** What a command prints: a table for a list, JSON with --json, only some fields with --json a,b. */
import { describe, it, expect } from 'vitest'
import { EXIT } from '../run.js'
import { cli, fakeHq } from './fakeHq.js'

const ROWS = [
  { taskId: 't1', key: 'SHOP-1', title: 'Pay', column: 'Doing', labels: ['gh:412'] },
  { taskId: 't2', key: 'SHOP-2', title: 'Refund', column: 'Done', labels: [] },
]
const listing = () => ({ text: JSON.stringify({ tasks: ROWS, total: 2, note: null }) })

describe('a list prints as a table by default @SC-2500', () => {
  it('a header, a row a task, and what the envelope says beneath', async () => {
    const { out, code } = await cli(['tasks', 'list', 'SHOP'], fakeHq(listing).fetch)
    expect(code).toBe(EXIT.done)
    expect(out).toBe('KEY     TITLE   COLUMN  LABELS\nSHOP-1  Pay     Doing   gh:412\nSHOP-2  Refund  Done\n\ntotal: 2')
  })

  it('says which fields it leaves out, and nothing when it shows them all', async () => {
    const event = { id: 'e1', title: 'Open in March', kind: 'decision', at: 'today', by: 'Sam', decidedBy: 'Sam', link: null, reason: 'The painter needs a week', projectId: 'p1' }
    const left = await cli(['tasks', 'list', 'SHOP'], fakeHq(() => ({ text: JSON.stringify({ events: [event] }) })).fetch)
    expect(left.err).toBe('Also in this list: reason. See them with --json.')
    expect((await cli(['tasks', 'list', 'SHOP'], fakeHq(listing).fetch)).err).toBe('')
    expect((await cli(['tasks', 'list', 'SHOP', '--json'], fakeHq(() => ({ text: JSON.stringify({ events: [event] }) })).fetch)).err).toBe('')
  })

  it('what a person answered is read whole, never cut to a cell', async () => {
    const words = `The company’s, as last year. ${'And keep a copy. '.repeat(10)}`.trim()
    const answers = [{ id: 'q1', question: 'Whose name is the permit in?', state: 'answered', options: ['The company’s'], words }, { id: 'q2', question: 'A picture?', state: 'dismissed', options: [], words: null }]
    const { out, err } = await cli(['tasks', 'list', 'SHOP'], fakeHq(() => ({ text: JSON.stringify({ answers, stillOpen: 1 }) })).fetch)
    expect(out).toMatch(/options:\s*(- )?The company’s/)
    expect(out).toContain(`words: ${words}`)
    expect(out).toContain('state: dismissed')
    expect(out).toContain('stillOpen: 1')
    expect(err).toBe('')
  })

  it('a single record still reads as key: value lines', async () => {
    const { out } = await cli(['tasks', 'update', 'SHOP-1', '--title', 'Paid'], fakeHq(() => ({ text: JSON.stringify({ key: 'SHOP-1', title: 'Paid' }) })).fetch)
    expect(out).toBe('key: SHOP-1\ntitle: Paid')
  })
})

describe('--json prints the whole answer, --json with fields only those of each item @SC-2500', () => {
  it('--json alone, before or after the command, is the whole answer', async () => {
    for (const argv of [['--json', 'tasks', 'list', 'SHOP'], ['tasks', 'list', 'SHOP', '--json']]) {
      expect(JSON.parse((await cli(argv, fakeHq(listing).fetch)).out)).toEqual({ tasks: ROWS, total: 2, note: null })
    }
  })

  it('after the command, the word after --json is its fields; before it, only --json=fields', async () => {
    const want = [{ key: 'SHOP-1', labels: ['gh:412'] }, { key: 'SHOP-2', labels: [] }]
    for (const argv of [['tasks', 'list', 'SHOP', '--json', 'key,labels'], ['tasks', 'list', '--json=key,labels', 'SHOP'], ['--json=key,labels', 'tasks', 'list', 'SHOP']]) {
      const { out, code } = await cli(argv, fakeHq(listing).fetch)
      expect(code).toBe(EXIT.done)
      expect(JSON.parse(out)).toEqual(want)
    }
  })

  it('a field the answer does not have is wrong usage, naming the fields it has', async () => {
    const { code, err } = await cli(['tasks', 'list', 'SHOP', '--json', 'key,nope'], fakeHq(listing).fetch)
    expect(code).toBe(EXIT.usage)
    expect(err).toMatch(/No field nope.*taskId, key, title/)
  })
})
