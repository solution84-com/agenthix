/**
 * The client's one door into hq: the endpoint MCP uses, with the person's connection token. It
 * speaks MCP's Streamable HTTP as a stateless client — each call its own request — and hq applies to it exactly the
 * checks it applies to any MCP client.
 */
import type { Tool } from './commands.js'

export type Fetch = (url: URL, init: { method: string; headers: Record<string, string>; body: string; redirect: 'manual' }) => Promise<{
  status: number
  headers: { get(name: string): string | null }
  text(): Promise<string>
}>

/** hq said no: an unknown, expired or revoked token, or a tool the connection may not use. */
export class Refused extends Error {}
/** The call did not complete: an answer the client cannot read, or an error hq reported. */
export class Failed extends Error {}
/** hq did not answer, or the server in front of it said hq was not there: worth trying again later. */
export class Unreachable extends Error {}

/**
 * The code hq's /mcp sets beside a tool's error text (`structuredContent.error.code`), or null when it set none: an
 * hq older than the code, or an error MCP itself made, such as a tool it doesn't list.
 */
export type ToolErrorCode = 'forbidden' | 'not_found' | 'invalid' | 'conflict' | 'unavailable' | null
export type CallResult = { text: string; error: false } | { text: string; error: true; code: ToolErrorCode }

const TOOL_ERROR_CODES = new Set(['forbidden', 'not_found', 'invalid', 'conflict', 'unavailable'])
/** A server in front of hq answering for it: hq itself is down or restarting. */
const GATEWAY_STATUSES = new Set([502, 503, 504])

const PROTOCOL_VERSION = '2025-06-18'

export class HqClient {
  private id = 0

  constructor(private readonly url: URL, private readonly token: string, private readonly fetch: Fetch, private readonly version: string) {}

  async tools(): Promise<Tool[]> {
    await this.initialize()
    const tools: Tool[] = []
    let cursor: string | undefined
    do {
      const page = (await this.rpc('tools/list', cursor ? { cursor } : {})) as { tools?: Tool[]; nextCursor?: string }
      tools.push(...(page.tools ?? []))
      cursor = page.nextCursor
    } while (cursor)
    return tools
  }

  async call(name: string, args: Record<string, unknown>): Promise<CallResult> {
    await this.initialize()
    const result = (await this.rpc('tools/call', { name, arguments: args })) as {
      content?: { type: string; text?: string }[]
      isError?: boolean
      structuredContent?: { error?: { code?: unknown } }
    }
    const text = (result.content ?? []).filter(c => c.type === 'text').map(c => c.text ?? '').join('\n')
    if (result.isError !== true) return { text, error: false }
    const code = result.structuredContent?.error?.code
    return { text, error: true, code: typeof code === 'string' && TOOL_ERROR_CODES.has(code) ? (code as ToolErrorCode) : null }
  }

  /** What hq said of itself when the client last met it: its instructions, which name the permissions that are off. */
  instructions: string | null = null

  /**
   * hq's sentence saying which of the connection's permissions are off, so their tools are not offered; null when it
   * says none is.
   */
  permissionsOff(): string | null {
    return /This connection's [^\n]*? (?:is|are) off, so their tools are not offered\./.exec(this.instructions ?? '')?.[0] ?? null
  }

  private async initialize(): Promise<void> {
    const met = (await this.rpc('initialize', { protocolVersion: PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: 'agenthix-cli', version: this.version } })) as { instructions?: unknown } | undefined
    this.instructions = typeof met?.instructions === 'string' ? met.instructions : null
  }

  private async rpc(method: string, params: Record<string, unknown>): Promise<unknown> {
    const id = ++this.id
    let response: Awaited<ReturnType<Fetch>>
    try {
      response = await this.fetch(this.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          authorization: `Bearer ${this.token}`,
          'mcp-protocol-version': PROTOCOL_VERSION,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
        // A redirect is never followed, so the token goes to the address given and nowhere else.
        redirect: 'manual',
      })
    } catch (err) {
      // The error's own words may hold the address; never the token, which is only in a header.
      throw new Unreachable(`Could not reach hq at ${this.url.origin}: ${err instanceof Error ? err.message : 'no answer'}`)
    }
    const body = await response.text()
    if (response.status === 401 || response.status === 403) throw new Refused(errorOf(body) ?? 'hq refused this connection.')
    if (GATEWAY_STATUSES.has(response.status)) throw new Unreachable(`hq at ${this.url.origin} is not answering (${response.status}). Try again later.`)
    if (response.status >= 300 && response.status < 400) throw new Failed(`hq answered with a redirect (${response.status}), which this client never follows. Check the address.`)
    if (response.status >= 400) throw new Failed(`hq answered ${response.status}${errorOf(body) ? `: ${errorOf(body)}` : ''}`)
    const message = messageOf(body, response.headers.get('content-type') ?? '', id)
    if (!message) throw new Failed('hq sent an answer this client cannot read.')
    if (message.error) throw new Failed(`hq: ${message.error.message ?? 'error'}`)
    return message.result
  }
}

type RpcMessage = { id?: number; result?: unknown; error?: { message?: string } }

function errorOf(body: string): string | null {
  try {
    const parsed = JSON.parse(body) as { error?: unknown }
    if (typeof parsed.error === 'string') return parsed.error
    if (parsed.error && typeof parsed.error === 'object' && typeof (parsed.error as { message?: unknown }).message === 'string') {
      return (parsed.error as { message: string }).message
    }
  } catch {
    // Not JSON: no reason to show.
  }
  return null
}

/** The JSON-RPC answer to `id`, from a JSON body or from an event stream's `data:` lines. */
function messageOf(body: string, contentType: string, id: number): RpcMessage | null {
  const candidates: string[] = contentType.includes('text/event-stream')
    ? body.split(/\r?\n\r?\n/).map(event => event.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n'))
    : [body]
  for (const text of candidates) {
    if (!text) continue
    try {
      const parsed = JSON.parse(text) as RpcMessage | RpcMessage[]
      const found = (Array.isArray(parsed) ? parsed : [parsed]).find(m => m.id === id)
      if (found) return found
    } catch {
      // An event that is not JSON is passed over.
    }
  }
  return null
}
