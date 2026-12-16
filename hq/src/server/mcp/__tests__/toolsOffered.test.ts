/**
 * A connection is offered only the tools its permission groups cover (adr-0090), read through a real MCP client:
 * tools/list leaves out the rest, and a call to one of them is refused and reaches no operation. The server's
 * instructions name the permissions that are off, so the person's tool can say what to turn on.
 */
import { describe, it, expect, vi } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'

const calls = vi.hoisted(() => [] as string[])
vi.mock('../../controlplane/operations', () => ({
  callOperation: vi.fn(async (name: string) => { calls.push(name); return { ok: true } }),
}))

import { createMcpServer } from '../mcpServer'
import { TOOL_GROUPS } from '../../controlplane/connectionGroups'
import { connectionCaller } from '../../../shared/testing/connectionCaller'
import type { ConnectionGroup } from '../../../shared/connections'

const ALWAYS = ['get_site_info', 'ping']

async function connect(groups: ConnectionGroup[]) {
  const server = createMcpServer({ caller: connectionCaller({ groups: new Set(groups) }) })
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test', version: '1.0.0' })
  await Promise.all([server.connect(serverSide), client.connect(clientSide)])
  return client
}

const toolsIn = (groups: ConnectionGroup[]) => Object.entries(TOOL_GROUPS).filter(([, g]) => groups.includes(g)).map(([name]) => name)

describe('the tools a connection is offered', () => {
  it('a read-only connection lists the read tools and no tool that writes', async () => {
    const client = await connect(['read'])
    const names = (await client.listTools()).tools.map(t => t.name).sort()
    expect(names).toEqual([...ALWAYS, ...toolsIn(['read'])].sort())
    expect(names).toEqual(expect.arrayContaining(['list_tasks', 'get_task_details', 'list_workforce_templates']))
    for (const write of ['create_task', 'update_task', 'add_comment', 'run_task', 'finish_sprint', 'create_board', 'propose_workforce_template']) {
      expect(names, write).not.toContain(write)
    }
  })

  it('a connection with every group lists every tool that has one', async () => {
    const client = await connect(['read', 'change_tasks', 'start_work', 'manage'])
    const names = (await client.listTools()).tools.map(t => t.name).sort()
    expect(names).toEqual([...ALWAYS, ...Object.keys(TOOL_GROUPS)].sort())
  })

  it("names the permissions that are off, and where its person turns them on; none when all are on", async () => {
    const instructions = (await connect(['read', 'change_tasks'])).getInstructions() ?? ''
    expect(instructions).toMatch(/"Start work" and "Manage" permissions are off.*Settings → Connections/)
    expect((await connect(['read', 'change_tasks', 'start_work', 'manage'])).getInstructions()).not.toMatch(/are off|is off/)
  })

  it('a call to a tool it was not offered is refused and reaches no operation', async () => {
    const client = await connect(['read'])
    calls.length = 0
    const result = await client.callTool({ name: 'create_task', arguments: { title: 'x', projectId: 'p' } })
    expect(result.isError).toBe(true)
    expect(calls).toEqual([])
    await client.callTool({ name: 'list_projects', arguments: {} })
    expect(calls).toEqual(['list_projects'])
  })
})
