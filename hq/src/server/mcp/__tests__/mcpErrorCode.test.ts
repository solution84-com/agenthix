/**
 * A tool's error at /mcp carries its kind beside its text (`structuredContent.error.code`), so a client such as
 * agenthix-cli can tell a refusal, something not there and an unreachable site from a failure.
 */
import { describe, it, expect, vi } from 'vitest'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { ControlPlaneError, type ControlPlaneErrorCode } from '../../controlplane/types'

// The operation's answer is what is under test here, not the operation: each call fails with the code it is asked for.
vi.mock('../../controlplane/operations', () => ({
  callOperation: vi.fn(async (_name: string, _ctx: unknown, args: { projectId?: string }) => {
    throw new ControlPlaneError(args.projectId as ControlPlaneErrorCode, `Refused with ${args.projectId}`)
  }),
}))

import { createMcpServer } from '../mcpServer'
import { connectionCaller } from '../../../shared/testing/connectionCaller'

type Registered = Record<string, { handler: (a: unknown) => Promise<{ isError?: boolean; content: { text: string }[]; structuredContent?: unknown }> }>
// The SDK keeps its registered tools on a field it does not type.
const tools = () => (createMcpServer({ caller: connectionCaller() }) as unknown as { _registeredTools: Registered })._registeredTools

describe("a tool's error says its kind @SC-2498", () => {
  it('answers each of the control plane\'s codes beside the text, which is unchanged', async () => {
    for (const code of ['forbidden', 'not_found', 'invalid', 'conflict', 'unavailable'] as const) {
      const answer = await tools().list_tasks!.handler({ projectId: code })
      expect(answer).toEqual({ isError: true, content: [{ type: 'text', text: `Refused with ${code}` }], structuredContent: { error: { code } } })
    }
  })

  it('carries the code through the MCP protocol, as a client receives it', async () => {
    const server = createMcpServer({ caller: connectionCaller() })
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair()
    const client = new Client({ name: 'test', version: '0' })
    await Promise.all([server.connect(serverSide), client.connect(clientSide)])
    try {
      const answer = await client.callTool({ name: 'list_tasks', arguments: { projectId: 'not_found' } })
      expect(answer.isError).toBe(true)
      expect(answer.structuredContent).toEqual({ error: { code: 'not_found' } })
    } finally {
      await client.close()
    }
  })
})
