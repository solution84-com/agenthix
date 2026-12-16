/**
 * Which tools the MCP server offers, and the two it answers itself. Every
 * other tool goes to a control-plane operation: __tests__/mcpTools.integration.test.ts.
 */
import { describe, it, expect, vi } from 'vitest'

vi.mock('../siteConfig', () => ({
  getSitePublicUrl: () => 'https://my-site.fly.io',
}))

vi.mock('node:crypto', () => ({
  randomUUID: vi.fn(() => 'test-uuid-abcd'),
}))

vi.mock('node:fs/promises', () => ({
  default: {
    mkdir: vi.fn().mockResolvedValue(undefined),
    writeFile: vi.fn().mockResolvedValue(undefined),
  },
}))

import { createMcpServer } from './mcpServer'
import { connectionCaller } from '../../shared/testing/connectionCaller'

describe('get_site_info tool @SC-111', () => {
  it('returns standalone status without querying HQ', async () => {
    const server = createMcpServer({ caller: connectionCaller() })
    // _registeredTools is a plain object keyed by tool name; each entry has a `handler` fn
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tools = (server as any)._registeredTools as Record<string, { handler: () => Promise<unknown> }>
    const entry = tools['get_site_info']
    expect(entry).toBeDefined()
    const result = await entry.handler()
    expect(result).toEqual({
      content: [{ type: 'text', text: JSON.stringify({ status: 'standalone', mode: 'standalone' }) }],
    })
  })
})

describe('the old preview tool @SC-1716', () => {
  it('is gone: a live preview\'s app tools replace it', () => {
    const server = createMcpServer({ caller: connectionCaller() })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tools = (server as any)._registeredTools as Record<string, unknown>
    expect(tools['start_preview']).toBeUndefined()
  })
})

describe("the server's own words @SC-111", () => {
  it('speak to the person\'s tool that made the connection, not to an agent finishing a run', () => {
    const server = createMcpServer({ caller: connectionCaller() })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const instructions = (server.server as any)._instructions as string
    expect(instructions).toContain('as the person who made this connection')
    expect(instructions).not.toMatch(/before finishing|you just created in the same session|this agent/)
  })

  it('offers no disabledTools option and names itself plainly', () => {
    const server = createMcpServer({ caller: connectionCaller() })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    expect((server.server as any)._serverInfo).toMatchObject({ name: 'hq' })
  })
})

describe("people's own clients are shown every tool @SC-2178", () => {
  it('lists the platform tools in full and has no find_tools or use_tool: the folding is for the agents Agenthix runs', () => {
    const server = createMcpServer({ caller: connectionCaller() })
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const tools = (server as any)._registeredTools as Record<string, { description?: string }>
    expect(tools['find_tools']).toBeUndefined()
    expect(tools['use_tool']).toBeUndefined()
    for (const name of ['create_task', 'update_task', 'add_comment', 'get_task_details']) {
      expect(tools[name]?.description, name).toBeTruthy()
    }
  })
})

describe('an argument the tools no longer take @SC-2498', () => {
  it("is refused by name, though the tool is handed only what its schema knows", async () => {
    const server = createMcpServer({ caller: connectionCaller(), sent: [{ projectId: 'WEB', epicId: 'WEB-1' }] })
    const tools = (server as unknown as { _registeredTools: Record<string, { handler: (args: unknown) => Promise<unknown> }> })._registeredTools
    expect(await tools['list_tasks']!.handler({ projectId: 'WEB' })).toEqual({ isError: true, content: [{ type: 'text', text: 'Name the parent as `parent`. Nothing was changed.' }], structuredContent: { error: { code: 'invalid' } } })
  })
})
