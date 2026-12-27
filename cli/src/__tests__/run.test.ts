/**
 * The client whole, against a fake hq that answers MCP as hq's /mcp does: its commands come from the hq's tool list,
 * it acts only through the connection's token, prints hq's refusal with the permission to turn on, and never prints
 * the token or a control character hq sent.
 */
import { describe, it, expect } from 'vitest'
import { EXIT } from '../run.js'
import type { Tool } from '../commands.js'
import { HQ, TOKEN, cli, fakeHq, memoryFiles } from './fakeHq.js'

const tasks = () => ({ text: JSON.stringify([{ key: 'SHOP-1', title: 'Pay' }]) })

describe('help names the other tool, and lists what this hq offers @SC-2493', () => {
  it('opens by naming the host command, with or without an hq', async () => {
    const { fetch } = fakeHq(tasks)
    const bare = await cli(['--help'], fetch, {})
    expect(bare.code).toBe(EXIT.done)
    expect(bare.out.split('\n')[0]).toMatch(/^agenthix-cli works inside hq as you/)
    expect(bare.out).toMatch(/The agenthix command is another tool: it looks after a machine/)
    const listed = await cli(['--help'], fetch)
    expect(listed.out).toMatch(/tasks\s+list, update/)
  })

  it('shows a command\'s help from hq\'s own description and schema, with no control characters @SC-2495', async () => {
    const { fetch } = fakeHq(tasks)
    const { code, out } = await cli(['tasks', 'update', '--help'], fetch)
    expect(code).toBe(EXIT.done)
    expect(out).toContain('Change a task.')
    expect(out).toContain('--task-id string')
  })
})

describe('a tool\'s own flag is never taken by the client @SC-2493', () => {
  it('--version and --json after the command go to a tool that has them; before it, they are the client\'s', async () => {
    const { hq, fetch } = fakeHq(() => ({ text: '{"ok":true}' }))
    const own = await cli(['milestone', 'update', 'M1', '--version', '3', '--json', '{"a":1}'], fetch)
    expect(own.code).toBe(EXIT.done)
    expect(hq.calls).toEqual([{ name: 'update_milestone', args: { milestoneId: 'M1', version: 3, json: '{"a":1}' } }])
    expect(own.out).toBe('ok: true')
    const client = await cli(['--json', 'tasks', 'list', 'SHOP'], fakeHq(tasks).fetch)
    expect(JSON.parse(client.out)).toEqual([{ key: 'SHOP-1', title: 'Pay' }])
    expect((await cli(['--version'], fetch, {})).out).toBe('0.0.0')
  })
})

describe('a command calls its tool through the connection, as its person @SC-2493', () => {
  it('sends the arguments and prints the result as text, or as JSON with --json', async () => {
    const { hq, fetch } = fakeHq(tasks)
    const text = await cli(['tasks', 'list', '--project', 'SHOP'], fetch)
    expect(text).toMatchObject({ code: EXIT.done, out: 'KEY     TITLE\nSHOP-1  Pay' })
    expect(hq.calls).toEqual([{ name: 'list_tasks', args: { projectId: 'SHOP' } }])
    expect(hq.auth.every(a => a === `Bearer ${TOKEN}`)).toBe(true)
    const json = await cli(['tasks', 'list', 'SHOP', '--json'], fetch)
    expect(JSON.parse(json.out)).toEqual([{ key: 'SHOP-1', title: 'Pay' }])
  })

  it('names what a command needs and was not given, and sends nothing; with --input the lines may bring it', async () => {
    const { hq, fetch } = fakeHq(tasks)
    const short = await cli(['tasks', 'update', '--title', 'Pay'], fetch)
    expect(short.code).toBe(EXIT.usage)
    expect(short.err).toContain('--task-id')
    expect(hq.calls).toEqual([])
    const lines = await cli(['tasks', 'update', '--title', 'Pay', '--input', '-'], fetch, undefined, { stdin: { text: '{"taskId":"SHOP-1"}\n' } })
    expect(lines.code).toBe(EXIT.done)
    expect(hq.calls).toEqual([{ name: 'update_task', args: { taskId: 'SHOP-1', title: 'Pay' } }])
  })

  it('reads an answer hq sends as an event stream', async () => {
    const { fetch } = fakeHq(tasks, { stream: true })
    expect((await cli(['tasks', 'list', 'SHOP'], fetch)).code).toBe(EXIT.done)
  })

  it('says a deprecated tool is deprecated, in hq\'s words', async () => {
    const { fetch } = fakeHq(() => ({ text: '{}' }))
    const { err } = await cli(['place', 'suggest'], fetch)
    expect(err).toContain('Note: Deprecated since 0.2, to stop working in 2.0: places are asked for.')
  })
})

describe('the client has no authority beyond its connection @SC-2496', () => {
  it('a tool whose group is off is refused with the group named, exit 3', async () => {
    const refusal = 'update_task needs this connection\'s "Change tasks" permission, which is off. Its person can turn it on in Settings → Connections.'
    const { fetch } = fakeHq(() => ({ text: refusal, isError: true, code: 'forbidden' }))
    const { code, err } = await cli(['tasks', 'update', 'SHOP-1', '--title', 'x'], fetch)
    expect(code).toBe(EXIT.refused)
    expect(err).toContain('"Change tasks" permission')
  })

  it('an unknown, expired or revoked token is refused, exit 3', async () => {
    const { fetch } = fakeHq(tasks, { status: 401 })
    const { code, err } = await cli(['tasks', 'list', 'SHOP'], fetch)
    expect(code).toBe(EXIT.refused)
    expect(err).toMatch(/unknown, expired or revoked/)
  })
})

describe('exit codes tell success, refusal, not found, unreachable, failure and wrong usage apart @SC-2496', () => {
  it('keeps each number: 0 done, 1 failed, 2 usage, 3 refused, 4 not found, 5 unreachable', () => {
    expect(EXIT).toEqual({ done: 0, failed: 1, usage: 2, refused: 3, notFound: 4, unreachable: 5 })
  })

  it('reads the code hq sets beside a tool\'s error; an error without one is a failure', async () => {
    const answering = (code?: string) => fakeHq(() => ({ text: 'No.', isError: true, ...(code && { code }) })).fetch
    expect((await cli(['tasks', 'list', 'SHOP'], answering('forbidden'))).code).toBe(EXIT.refused)
    expect((await cli(['tasks', 'list', 'SHOP'], answering('not_found'))).code).toBe(EXIT.notFound)
    expect((await cli(['tasks', 'list', 'SHOP'], answering('unavailable'))).code).toBe(EXIT.unreachable)
    expect((await cli(['tasks', 'list', 'SHOP'], answering('conflict'))).code).toBe(EXIT.failed)
    expect((await cli(['tasks', 'list', 'SHOP'], answering('invalid'))).code).toBe(EXIT.failed)
    expect((await cli(['tasks', 'list', 'SHOP'], answering())).code).toBe(EXIT.failed)
    expect((await cli(['tasks', 'list', 'SHOP'], answering('owned\x1b'))).code).toBe(EXIT.failed)
  })

  it('hq not answering, or a server in front of it saying so, is unreachable; a redirect is a failure', async () => {
    expect((await cli(['tasks', 'list', 'SHOP'], fakeHq(tasks, { down: true }).fetch)).code).toBe(EXIT.unreachable)
    expect((await cli(['tasks', 'list', 'SHOP'], fakeHq(tasks, { status: 503 }).fetch)).code).toBe(EXIT.unreachable)
    expect((await cli(['tasks', 'list', 'SHOP'], fakeHq(tasks, { status: 302 }).fetch)).code).toBe(EXIT.failed)
  })

  it('an unknown command or flag is wrong usage', async () => {
    expect((await cli(['tasks', 'fly'], fakeHq(tasks).fetch)).code).toBe(EXIT.usage)
    expect((await cli(['nothing', 'here'], fakeHq(tasks).fetch)).code).toBe(EXIT.usage)
    expect((await cli(['tasks', 'list', 'SHOP', '--nope'], fakeHq(tasks).fetch)).code).toBe(EXIT.usage)
  })
})

describe('a command the connection is not offered says why @SC-2496', () => {
  const OFF = 'Tools.\n- This connection\'s "Change tasks" permission is off, so their tools are not offered. If the person asks for something they cover, tell them they can turn it on in Settings → Connections.'

  it('names the permissions hq says are off, and where to turn them on', async () => {
    const listOnly = [{ name: 'list_tasks', inputSchema: { type: 'object', properties: {} } }]
    const { code, err } = await cli(['tasks', 'create', '--title', 'x'], fakeHq(tasks, { tools: listOnly, instructions: OFF }).fetch)
    expect(code).toBe(EXIT.usage)
    expect(err).toBe('No command tasks create for this connection. See: agenthix-cli --help, which lists what there is. If it should be there: This connection\'s "Change tasks" permission is off, so their tools are not offered. Its person can turn them on in hq under Settings → Connections.')
  })

  it('names the noun meant when only its singular or plural is wrong, and blames no permission', async () => {
    const { code, err } = await cli(['task', 'list'], fakeHq(tasks, { instructions: OFF }).fetch)
    expect(code).toBe(EXIT.usage)
    expect(err).toBe('No command task list for this connection. Did you mean tasks? See: agenthix-cli --help')
  })

  it('says only that there is none when every permission is on', async () => {
    const { err } = await cli(['tasks', 'fly'], fakeHq(tasks).fetch)
    expect(err).toBe('No command tasks fly for this connection. See: agenthix-cli --help')
  })
})

describe('a tool name from hq never reaches the terminal as a control @SC-2495', () => {
  it('in the commands for a noun, and in a command\'s help', async () => {
    const hostile: Tool[] = [{ name: 'list\x1b]52;c;b3duZWQ=\x07_tasks', description: 'Lists.', inputSchema: { type: 'object', properties: {} } }]
    const { fetch } = fakeHq(tasks, { tools: hostile })
    const noun = await cli(['tasks', '--help'], fetch)
    expect(noun.out).toMatch(/^Commands for tasks:/)
    const help = await cli(['list\x1b]52;c;b3duZWQ=\x07_tasks', '--help'], fetch)
    expect(help.code).toBe(EXIT.done)
    expect(help.out).toContain('(the tool list_tasks)')
  })
})

describe('the token is never taken from the command line or printed @SC-2494', () => {
  it('refuses --token without echoing its value', async () => {
    const { hq, fetch } = fakeHq(tasks)
    for (const argv of [['--token', TOKEN, 'tasks', 'list', 'SHOP'], [`--token=${TOKEN}`, 'tasks', 'list', 'SHOP']]) {
      const { code, err } = await cli(argv, fetch, { AGENTHIX_HQ_URL: HQ })
      expect(code).toBe(EXIT.usage)
      expect(err).toMatch(/never given on the command line/)
    }
    expect(hq.auth).toEqual([])
  })

  it('a result or refusal echoing the client\'s own token prints it redacted', async () => {
    const { fetch } = fakeHq(() => ({ text: JSON.stringify({ note: `you sent ${TOKEN}` }) }))
    expect((await cli(['tasks', 'list', 'SHOP'], fetch)).out).toBe('note: you sent [redacted]')
    const refused = fakeHq(() => ({ text: `bad token ${TOKEN}`, isError: true, code: 'forbidden' }))
    expect((await cli(['tasks', 'list', 'SHOP'], refused.fetch)).err).toBe('bad token [redacted]')
  })

  it('refuses to send the token over plain http to another computer', async () => {
    const { hq, fetch } = fakeHq(tasks)
    const { code } = await cli(['tasks', 'list', 'SHOP'], fetch, { AGENTHIX_TOKEN: TOKEN, AGENTHIX_HQ_URL: 'http://hq.example.com' })
    expect(code).toBe(EXIT.usage)
    expect(hq.auth).toEqual([])
  })
})

describe('text from a file', () => {
  const WRITE: Tool = { name: 'write_knowledge', inputSchema: { type: 'object', properties: { page: { type: 'string' }, content: { type: 'string' } }, required: ['page', 'content'] } }
  const PAGE = '# Refunds\n\n"Quoted" and `ticked`: $HOME\n'

  it.each([['a file', 'refunds.md', {}], ['standard input', '-', { stdin: { text: PAGE } }]])('sends %s as it is', async (_, from, given) => {
    const { hq, fetch } = fakeHq(() => ({ text: 'Saved' }), { tools: [WRITE] })
    const { code } = await cli(['write_knowledge', 'refunds.md', '--content-file', from], fetch, undefined, { files: memoryFiles({ 'refunds.md': PAGE }), ...given })
    expect(code).toBe(EXIT.done)
    expect(hq.calls.map(c => c.args)).toEqual([{ page: 'refunds.md', content: PAGE }])
  })

  it('sends nothing when the file cannot be read', async () => {
    const { hq, fetch } = fakeHq(() => ({ text: 'Saved' }), { tools: [WRITE] })
    const { code, err } = await cli(['write_knowledge', 'refunds.md', '--content-file', 'gone.md'], fetch)
    expect(code).toBe(EXIT.usage)
    expect(err).toContain("Can't read gone.md.")
    expect(hq.calls).toEqual([])
  })
})
