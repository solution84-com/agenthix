/** --limit and --all: a list that pages is read across hq's pages, to N items or to its end. */
import { describe, it, expect } from 'vitest'
import { EXIT } from '../run.js'
import type { Tool } from '../commands.js'
import { cli, fakeHq, memoryFiles } from './fakeHq.js'

const MAX = 200
const LIST: Tool = {
  name: 'list_tasks',
  inputSchema: {
    type: 'object',
    properties: {
      projectId: { type: 'string' },
      label: { type: 'string' },
      limit: { type: 'number', description: `At most this many a page (default 50, at most ${MAX})` },
      cursor: { type: 'string' },
    },
    required: ['projectId'],
  },
}
const READ: Tool = { name: 'read_knowledge', inputSchema: { type: 'object', properties: { page: { type: 'string' }, limit: { type: 'number' } }, required: ['page'] } }
const TOOLS = [LIST, READ, { name: 'create_task', inputSchema: { type: 'object', properties: {} } }]

/** hq's list_tasks over `count` tasks: a page of `limit` (50 by default, at most 200), on from the cursor. */
function pagingHq(count: number) {
  return fakeHq((name, raw) => {
    if (name === 'read_knowledge') return { text: JSON.stringify({ lines: (raw as { limit?: number }).limit ?? null }) }
    const args = raw as { limit?: number; cursor?: string }
    const from = args.cursor ? Number(args.cursor.slice(1)) : 0
    const size = Math.min(args.limit ?? 50, MAX)
    const tasks = Array.from({ length: Math.max(0, Math.min(size, count - from)) }, (_, i) => ({ key: `SHOP-${from + i + 1}`, title: `Task ${from + i + 1}` }))
    const end = from + tasks.length
    const nextCursor = end < count ? `c${end}` : null
    return { text: JSON.stringify({ tasks, total: count, nextCursor, ...(nextCursor ? { note: `Tasks ${from + 1} to ${end} of ${count}; call again with cursor` } : {}) }) }
  }, { tools: TOOLS })
}

const keysOf = (out: string) => (JSON.parse(out) as { tasks: { key: string }[] }).tasks.map(t => t.key)

describe('a list that pages gives 50 by default, --limit N, or --all to its end @SC-2503', () => {
  it('by default, the first 50, saying how many there are and how to read on', async () => {
    const { hq, fetch } = pagingHq(261)
    const { code, out, err } = await cli(['tasks', 'list', 'SHOP', '--json'], fetch)
    expect(code).toBe(EXIT.done)
    expect(keysOf(out)).toHaveLength(50)
    expect(JSON.parse(out)).toMatchObject({ total: 261, nextCursor: 'c50' })
    expect(JSON.parse(out).note).toBeUndefined()
    expect(err).toBe('Showing 50 of 261. Add --all for every one, or --limit <n>.')
    expect(hq.calls).toHaveLength(1)
  })

  it('--all follows nextCursor to the last item, in pages as large as the tool allows, each item once', async () => {
    const { hq, fetch } = pagingHq(461)
    const { out, err } = await cli(['tasks', 'list', 'SHOP', '--all', '--json'], fetch)
    const keys = keysOf(out)
    expect(keys).toHaveLength(461)
    expect(new Set(keys).size).toBe(461)
    expect(keys.at(-1)).toBe('SHOP-461')
    expect(JSON.parse(out).nextCursor).toBeNull()
    expect(err).toBe('')
    expect(hq.calls.map(c => c.args)).toEqual([
      { projectId: 'SHOP', limit: 200 },
      { projectId: 'SHOP', limit: 200, cursor: 'c200' },
      { projectId: 'SHOP', limit: 200, cursor: 'c400' },
    ])
  })

  it('--limit N reads across pages to N, asking each page for no more than remain', async () => {
    const { hq, fetch } = pagingHq(500)
    const { out } = await cli(['tasks', 'list', 'SHOP', '--limit', '250', '--json', 'key'], fetch)
    expect(JSON.parse(out)).toHaveLength(250)
    expect(hq.calls.map(c => (c.args as { limit: number }).limit)).toEqual([250, 50])
    const few = await cli(['tasks', 'list', 'SHOP', '--limit=3'], pagingHq(10).fetch)
    expect(few.out.split('\n')).toHaveLength(1 + 3 + 2)
    expect(few.out).toMatch(/total: 10/)
  })

  it('a table shows every row read, the total beneath', async () => {
    const { out } = await cli(['tasks', 'list', 'SHOP', '--all'], pagingHq(120).fetch)
    const lines = out.split('\n')
    expect(lines[0]).toMatch(/^KEY\s+TITLE$/)
    expect(lines.filter(l => l.startsWith('SHOP-'))).toHaveLength(120)
    expect(out).toMatch(/total: 120$/)
  })

  it('refuses a --limit that is not a positive whole number, and --all on a command that does not page', async () => {
    expect((await cli(['tasks', 'list', 'SHOP', '--limit', '0'], pagingHq(5).fetch)).code).toBe(EXIT.usage)
    expect((await cli(['tasks', 'list', 'SHOP', '--limit', 'x'], pagingHq(5).fetch)).code).toBe(EXIT.usage)
    expect((await cli(['knowledge', 'read', 'a.md', '--all'], pagingHq(5).fetch)).code).toBe(EXIT.usage)
  })

  it('on a command that does not page, --limit is the tool\'s own', async () => {
    const { out } = await cli(['knowledge', 'read', 'a.md', '--limit', '7', '--json'], pagingHq(5).fetch)
    expect(JSON.parse(out)).toEqual({ lines: 7 })
  })
})

describe('with --input, paging applies to each line @SC-2503', () => {
  it('--all reads each line\'s list to its end, and says how many each found', async () => {
    const files = memoryFiles({ '/q.jsonl': '{"label":"gh:1"}\n{"label":"gh:2"}\n' })
    const { hq, fetch } = pagingHq(230)
    const { out, code } = await cli(['tasks', 'list', 'SHOP', '--all', '--input', '/q.jsonl'], fetch, undefined, { files })
    expect(code).toBe(EXIT.done)
    expect(out.split('\n')).toEqual(['line 1: done: 230 tasks', 'line 2: done: 230 tasks'])
    expect(hq.calls).toHaveLength(4)
  })

  it('without it, each line says how many more there are', async () => {
    const files = memoryFiles({ '/q.jsonl': '{"label":"gh:1"}\n' })
    const { out } = await cli(['tasks', 'list', 'SHOP', '--input', '/q.jsonl'], pagingHq(230).fetch, undefined, { files })
    expect(out).toBe('line 1: done: 50 tasks of 230 (--all for every one)')
  })
})
