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
  callOperation: vi.fn(async (name: string) => { calls.push(name); return name === 'read_knowledge' ? '     1\t# "Refunds"' : { ok: true } }),
}))

import { createMcpServer } from '../mcpServer'
import { TOOL_GROUPS } from '../../controlplane/connectionGroups'
import { connectionCaller } from '../../../shared/testing/connectionCaller'
import { CONNECTION_GROUPS, type ConnectionGroup } from '../../../shared/connections'

const ALWAYS = ['get_site_info', 'ping']
const READ_PAGES = ['read_knowledge', 'search_knowledge', 'list_artefacts', 'read_artefact', 'read_status']
const PERSON = ['ask_question', 'list_questions', 'read_answers', 'close_question', 'withdraw_question', 'record_event', 'list_events', 'report_work', 'read_working_with_you', 'write_working_with_you']
const WRITE_PAGES = ['edit_knowledge', 'write_knowledge', 'publish_artefact', 'write_status', 'start_artefact_upload']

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
    const client = await connect([...CONNECTION_GROUPS])
    const names = (await client.listTools()).tools.map(t => t.name).sort()
    expect(names).toEqual([...ALWAYS, ...Object.keys(TOOL_GROUPS), ...READ_PAGES, ...WRITE_PAGES, ...PERSON].sort())
  })

  it('asks and answers for its person with Change tasks', async () => {
    const names = (await (await connect(['change_tasks'])).listTools()).tools.map(t => t.name)
    expect(names).toEqual(expect.arrayContaining(PERSON))
  })

  it('offers pages by their own permissions, never deleting, and gives a page as its words', async () => {
    const client = await connect(['read_pages'])
    expect((await client.listTools()).tools.map(t => t.name).sort()).toEqual([...ALWAYS, ...READ_PAGES].sort())
    const page = await client.callTool({ name: 'read_knowledge', arguments: { page: 'shop:refunds.md' } })
    expect(page.content).toEqual([{ type: 'text', text: '     1\t# "Refunds"' }])
  })

  it("names the permissions that are off, and where its person turns them on; none when all are on", async () => {
    const instructions = (await connect(['read', 'change_tasks'])).getInstructions() ?? ''
    expect(instructions).toMatch(/"Start work", "Read pages", "Write pages" and "Manage" permissions are off.*Settings → Connections/)
    expect((await connect([...CONNECTION_GROUPS])).getInstructions()).not.toMatch(/are off|is off/)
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
