/**
 * A fake hq that answers MCP as hq's /mcp does, and the client run whole against it, with files kept in memory.
 */
import { expect } from 'vitest'
import { run, type Io } from '../run.js'
import type { Fetch } from '../hqClient.js'
import type { Tool } from '../commands.js'
import type { FileAccess } from '../token.js'

export const TOKEN = 'ahx_conn_cnVuLXRlc3QtdG9rZW4tbmV2ZXItcHJpbnRlZA'
export const HQ = 'https://hq.example.com'

export const TOOLS: Tool[] = [
  { name: 'list_tasks', description: 'A project\'s tasks.', inputSchema: { type: 'object', properties: { projectId: { type: 'string' } }, required: ['projectId'] } },
  { name: 'update_task', description: 'Change a task.\x1b[2J\x1b]0;owned\x07', inputSchema: { type: 'object', properties: { taskId: { type: 'string' }, title: { type: 'string' } }, required: ['taskId'] } },
  // A tool whose schema has flags named like the client's own switches.
  { name: 'update_milestone', description: 'Change a milestone.', inputSchema: { type: 'object', properties: { milestoneId: { type: 'string' }, version: { type: 'number' }, json: { type: 'string' } }, required: ['milestoneId'] } },
  { name: 'suggest_place', description: 'Suggest a place. Deprecated since 0.2, to stop working in 2.0: places are asked for.', inputSchema: { type: 'object', properties: {} } },
]

export type Answer = { text: string; isError?: boolean; code?: string }
export type Hq = { calls: { name: string; args: unknown }[]; auth: string[] }
/** `status`: every request answered with it, or `(n) => status` for the nth tool call alone. */
export type HqOptions = { status?: number; callStatus?: (n: number) => number | undefined; stream?: boolean; down?: boolean; tools?: Tool[]; address?: string; instructions?: string }

export function fakeHq(answer: (name: string, args: unknown) => Answer, opts: HqOptions = {}): { hq: Hq; fetch: Fetch } {
  const hq: Hq = { calls: [], auth: [] }
  const fetch: Fetch = async (url, init) => {
    if (opts.down) throw new Error('connect ECONNREFUSED')
    expect(init.redirect).toBe('manual')
    expect(url.href).toBe(`${opts.address ?? HQ}/mcp`)
    hq.auth.push(init.headers.authorization ?? '')
    const message = JSON.parse(init.body) as { id: number; method: string; params: { name?: string; arguments?: unknown } }
    if (opts.status) return reply(opts.status, JSON.stringify({ error: 'Unauthorized: this connection is unknown, expired or revoked' }))
    let result: unknown = {}
    if (message.method === 'initialize') result = { protocolVersion: '2025-06-18', capabilities: {}, serverInfo: { name: 'hq', version: '1.0.0' }, ...(opts.instructions && { instructions: opts.instructions }) }
    if (message.method === 'tools/list') result = { tools: opts.tools ?? TOOLS }
    if (message.method === 'tools/call') {
      hq.calls.push({ name: message.params.name!, args: message.params.arguments })
      const status = opts.callStatus?.(hq.calls.length)
      if (status) return reply(status, 'Bad gateway')
      const a = answer(message.params.name!, message.params.arguments)
      result = { content: [{ type: 'text', text: a.text }], ...(a.isError && { isError: true }), ...(a.code && { structuredContent: { error: { code: a.code } } }) }
    }
    const json = JSON.stringify({ jsonrpc: '2.0', id: message.id, result })
    return opts.stream ? reply(200, `event: message\ndata: ${json}\n\n`, 'text/event-stream') : reply(200, json)
  }
  return { hq, fetch }
}

function reply(status: number, body: string, type = 'application/json') {
  return { status, headers: { get: (n: string) => (n.toLowerCase() === 'content-type' ? type : null) }, text: async () => body }
}

/** Files in memory: what the client wrote, each owner-only as the real ones are. */
export function memoryFiles(start: Record<string, string> = {}): FileAccess & { files: Map<string, string> } {
  const files = new Map(Object.entries(start))
  return {
    files,
    read: f => files.get(f) ?? null,
    mode: f => (files.has(f) ? { mode: 0o100600, uid: 501 } : null),
    uid: () => 501,
    write: (f, text) => { files.set(f, text) },
    remove: f => files.delete(f),
  }
}

export type Given = { files?: FileAccess; stdin?: { isTTY?: boolean; text?: string; typed?: string } }

export async function cli(argv: string[], fetch: Fetch, env: Record<string, string> = { AGENTHIX_TOKEN: TOKEN, AGENTHIX_HQ_URL: HQ }, given: Given = {}) {
  const out: string[] = []
  const err: string[] = []
  const prompts: string[] = []
  const stdin = given.stdin
  const io: Io = {
    env, fetch, version: '0.0.0',
    files: given.files ?? memoryFiles(),
    ...(stdin && {
      stdin: {
        isTTY: stdin.isTTY ?? false,
        read: async () => stdin.text ?? '',
        hidden: async (prompt: string) => { prompts.push(prompt); return stdin.typed ?? '' },
      },
    }),
    out: t => out.push(t), err: t => err.push(t),
  }
  const code = await run(argv, io)
  const all = [...out, ...err, ...prompts].join('\n')
  // Whatever happened, the token was not printed and no control character reached the terminal.
  expect(all).not.toContain(TOKEN)
  expect(all).not.toMatch(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/)
  return { code, out: out.join('\n'), err: err.join('\n'), prompts }
}
