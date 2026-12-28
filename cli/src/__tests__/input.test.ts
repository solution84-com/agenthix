/** --input: one call a line, a result line each, failures don't stop the rest, then a count and an exit code. */
import { describe, it, expect } from 'vitest'
import { exitOfRun } from '../input.js'
import { EXIT } from '../run.js'
import type { Tool } from '../commands.js'
import { cli, fakeHq, memoryFiles } from './fakeHq.js'

const CREATE: Tool = {
  name: 'create_task',
  description: 'Create a task.',
  inputSchema: { type: 'object', properties: { projectId: { type: 'string' }, title: { type: 'string' }, labels: { type: 'array', items: { type: 'string' } } }, required: ['projectId', 'title'] },
}
// list_tasks makes the noun plural: tasks create.
const TOOLS: Tool[] = [CREATE, { name: 'list_tasks', inputSchema: { type: 'object', properties: {} } }]
let next = 0
const made = (_: string, args: unknown) => {
  const { title } = args as { title: string }
  if (title === 'Refused') return { text: 'create_task needs this connection\'s "Change tasks" permission, which is off.', isError: true, code: 'forbidden' }
  return { text: JSON.stringify({ success: true, taskId: `t${++next}`, task: { taskId: `t${next}`, key: `SHOP-${next}`, title } }) }
}
const LINES = [
  '{"title":"Checkout rebuilt","labels":["gh:413"]}',
  '',
  'not json',
  '{"title":"Refused"}',
  '{"title":"Unknown","colour":"blue"}',
  '{"title":"Gateway down"}',
  '{"title":"Refunds"}',
].join('\n')

describe('--input runs the command once a line, and goes on past a failure @SC-2501', () => {
  it('prints a line each, numbered as in the file, then the count; the exit code is 1 when failures differ', async () => {
    next = 0
    const files = memoryFiles({ '/load.jsonl': LINES })
    // The sixth line's call meets a server in front of hq that says it is down.
    const { hq, fetch } = fakeHq(made, { tools: TOOLS, callStatus: n => (n === 3 ? 503 : undefined) })
    const { code, out, err } = await cli(['tasks', 'create', '--project', 'SHOP', '--input', '/load.jsonl'], fetch, undefined, { files })
    expect(out.split('\n')).toEqual([
      'line 1: done: SHOP-1 Checkout rebuilt',
      'line 3: failed: not JSON: each line is one JSON object of arguments',
      'line 4: refused: create_task needs this connection\'s "Change tasks" permission, which is off.',
      'line 5: wrong usage: create_task takes no colour; nothing was sent',
      expect.stringMatching(/^line 6: unreachable: hq at https:\/\/hq\.example\.com is not answering \(503\)/),
      'line 7: done: SHOP-2 Refunds',
    ])
    expect(err).toBe('2 done, 4 failed.')
    expect(code).toBe(EXIT.failed)
    // Each line's arguments over the flags given; the line that names an unknown argument sends nothing.
    expect(hq.calls.map(c => c.args)).toEqual([
      { projectId: 'SHOP', title: 'Checkout rebuilt', labels: ['gh:413'] },
      { projectId: 'SHOP', title: 'Refused' },
      { projectId: 'SHOP', title: 'Gateway down' },
      { projectId: 'SHOP', title: 'Refunds' },
    ])
  })

  it('with --json, prints one JSON object a line, with only the fields asked for', async () => {
    next = 0
    const { code, out, err } = await cli(['tasks', 'create', '--project', 'SHOP', '--input', '-', '--json', 'key'], fakeHq(made, { tools: TOOLS }).fetch, undefined, {
      stdin: { text: '{"title":"A"}\n{"title":"Refused"}\n' },
    })
    expect(out.split('\n').map(l => JSON.parse(l))).toEqual([
      { line: 1, ok: true, result: { key: 'SHOP-1' } },
      { line: 2, ok: false, exit: EXIT.refused, error: 'create_task needs this connection\'s "Change tasks" permission, which is off.' },
    ])
    expect(err).toBe('1 done, 1 failed.')
    expect(code).toBe(EXIT.refused)
  })

  it('every line done is exit 0; a file it cannot read is wrong usage', async () => {
    next = 0
    const ok = await cli(['create_task', '--project', 'SHOP', '--input', '/a'], fakeHq(made, { tools: TOOLS }).fetch, undefined, { files: memoryFiles({ '/a': '{"title":"A"}\n{"title":"B"}' }) })
    expect(ok).toMatchObject({ code: EXIT.done, err: '2 done, 0 failed.' })
    expect((await cli(['tasks', 'create', '--input', '/missing'], fakeHq(made, { tools: TOOLS }).fetch)).code).toBe(EXIT.usage)
  })

  it('the exit code is the one every failure shares, else 1', () => {
    expect(exitOfRun([])).toBe(EXIT.done)
    expect(exitOfRun([EXIT.notFound, EXIT.notFound])).toBe(EXIT.notFound)
    expect(exitOfRun([EXIT.notFound, EXIT.refused])).toBe(EXIT.failed)
  })
})
