import { SERVER_URL } from './urls'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- each tool answers in its own shape
/** Calls one of hq's tools as a tool outside it does, through a connection's token; throws hq's words when it refuses. */
export async function callTool(token: string, name: string, args: Record<string, unknown>): Promise<any> {
  const res = await fetch(`${SERVER_URL}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', authorization: `Bearer ${token}`, 'mcp-protocol-version': '2025-06-18' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }),
  })
  const body = await res.text()
  const said = body.split('\n').find(l => l.startsWith('data:'))?.slice('data:'.length) ?? body
  const { result, error } = JSON.parse(said) as { result?: { isError?: boolean; content?: Array<{ text?: string }> }; error?: { message: string } }
  const text = result?.content?.map(c => c.text ?? '').join('\n') ?? error?.message ?? body
  if (!result || result.isError) throw new Error(`${name}: ${text}`)
  // A page's text comes as it is; everything else as JSON.
  try { return JSON.parse(text) } catch { return text }
}
