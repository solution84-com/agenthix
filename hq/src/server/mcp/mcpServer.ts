/**
 * MCP Server Factory
 * ===================
 *
 * Exports `createMcpServer`, which creates a fresh `McpServer` instance with
 * all tools registered. Called once per incoming MCP request — a new server
 * instance is created for each request in stateless Streamable HTTP mode.
 *
 * Tool handlers are thin wrappers: parse input → dispatch to the control-plane
 * operations registry → format response. Business logic (including
 * authorization) lives in src/server/controlplane/*Ops.ts, not here.
 *
 * ## Tools
 *
 * - `ping` and `get_site_info` — answered here; they touch no data
 * - every tool of `CONTROL_PLANE_TOOLS` (controlplane/toolSchemas.ts), each dispatched through `callOperation`
 * - the organisation's task types' tools (controlplane/orgTaskTypeToolSchemas.ts), a connection's alone
 * - the knowledge tools as a connection takes them (controlplane/knowledgeToolSchemas.ts)
 * - the workforce tools (workforceTools.ts)
 *
 * A person's connection is the only caller (handler.ts). It is offered only the tools its permission groups cover
 * (connectionGroups.ts), so a tool it may not call is neither listed nor registered; `callOperation` refuses one
 * again at the call.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { registerWorkforceTools } from './workforceTools'
import { callOperation } from '../controlplane/operations'
import { refuseRetiredArguments } from '../controlplane/retiredArguments'
import { ControlPlaneError, type CallerContext, type ControlPlaneErrorCode } from '../controlplane/types'
import { CONTROL_PLANE_TOOLS } from '../controlplane/toolSchemas'
import { CONNECTION_KNOWLEDGE_TOOLS } from '../controlplane/knowledgeToolSchemas'
import { PLACE_ARTEFACT_TOOLS } from '../../placeArtefacts/toolSchemas'
import { QUESTION_TOOLS } from '../../questions/toolSchemas'
import { EVENT_TOOLS } from '../../events/toolSchemas'
import { REPORT_TOOLS } from '../../projects/holder/reportToolSchemas'
import { WORKING_WITH_YOU_TOOLS } from '../../workingWithYou/toolSchemas'
import { ORG_TASK_TYPE_TOOLS } from '../controlplane/orgTaskTypeToolSchemas'
import { connectionOffers } from '../controlplane/connectionGroups'
import { BRANDING, TASK_MODEL_CONCEPTS } from '@agenthix/core'
import { CONNECTION_GROUPS, CONNECTION_GROUP_INFO } from '../../shared/connections'

// ── Response helpers ──────────────────────────────────────────────────────────

function mcpOk(data: unknown) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(data) }] }
}

/** Shape of the `runOp` helper below — shared with workforceTools.ts so it
 *  dispatches through the same control-plane registry rather than duplicating
 *  the try/catch-and-render logic. */
export type RunOp = (name: string, args: unknown) => Promise<{
  content: Array<{ type: 'text'; text: string }>
  isError?: true
  structuredContent?: { error: { code: ControlPlaneErrorCode } }
}>

/** The line naming a connection's permissions that are off, whose tools it is not offered; none when all are on. */
function offPermissionsLine(caller: CallerContext): string[] {
  if (caller.kind !== 'connection') return []
  const off = CONNECTION_GROUPS.filter(g => !caller.connection.groups.has(g)).map(g => `"${CONNECTION_GROUP_INFO[g].label}"`)
  if (off.length === 0) return []
  const named = off.length === 1 ? `${off[0]} permission is` : `${off.slice(0, -1).join(', ')} and ${off.at(-1)} permissions are`
  return [`- This connection's ${named} off, so their tools are not offered. If the person asks for something they cover, tell them they can turn it on in Settings → Connections.`]
}

// ── MCP Server ────────────────────────────────────────────────────────────────

/** `sent`: the arguments of the request's tool calls as they came; a tool is handed only those its schema knows. */
export function createMcpServer(opts: { caller: CallerContext; sent?: readonly unknown[] }): McpServer {
  // Every data-touching tool dispatches through the control-plane operations
  // registry (src/server/controlplane), which owns authorization itself — this
  // wiring stays thin (spec §7.2, plan 5b-2 tasks 3–4).
  const callerCtx = opts.caller
  const offers = (name: string) => callerCtx.kind !== 'connection' || connectionOffers(callerCtx.connection, name)
  const runOp: RunOp = async (name, args) => {
    try {
      opts.sent?.forEach(refuseRetiredArguments)
      const result = await callOperation(name, callerCtx, args)
      return { content: [{ type: 'text' as const, text: typeof result === 'string' ? result : JSON.stringify(result) }] }
    } catch (e) {
      // The text is the same for every client; the code beside it lets a script tell a refusal from a failure.
      if (e instanceof ControlPlaneError) {
        return { isError: true, content: [{ type: 'text' as const, text: e.message }], structuredContent: { error: { code: e.code } } }
      }
      throw e
    }
  }

  const server = new McpServer(
    { name: 'hq', version: '1.0.0' },
    {
      instructions: [
        `${BRANDING.displayName} task management tools, for working on the organisation's tasks as the person who made this connection.`,
        '',
        'Key concepts:',
        ...TASK_MODEL_CONCEPTS,
        '',
        'Working with these tools:',
        '- Report on a task with add_comment: what was done, the result, or why it could not proceed. The comment is posted as the person who made this connection, and everyone who sees the task reads it, people who can\'t see its project\'s work included.',
        '- Move a task with update_task (its columnId, or its state) to say it is finished, blocked or needs a person, and add a comment saying why.',
        '- Create a task with create_task for new work: it starts in Backlog unless you name a status or a state, and nothing starts it until someone does.',
        '- Do not call run_task on a task that was just created unless the person asked for it to start.',
        '- Starting work (run_task, create_task with queue: true, set_task_schedule) and routines need this connection\'s Start work permission; what they start is on behalf of the person who made this connection.',
        ...(offers('read_knowledge') ? ["- What the organisation and its projects have written down is in Knowledge: look there with search_knowledge before asking the person. To change a page, read it first and pass its version; if it changed since, start again from the text you are given."] : []),
        ...(offers('write_status') ? ["- A project has one status update, a page you write and design: read_status first, then write_status with its version, which replaces the whole page. Other pages for the project's people go in its artefacts, with publish_artefact."] : []),
        ...(offers('record_event') ? ["- When something is decided that people would look up in three months, or there is a release, an incident or a change of plan, record it with record_event. Before you reopen a matter, look for it with list_events."] : []),
        ...(offers('report_work') ? ["- While you work on a task, say so with report_work: when you start, now and then as you go, when you need your person, and when you stop. Move the task yourself with update_task: In progress when you start, Done when it is finished."] : []),
        ...(offers('ask_question') ? ["- When you need the person to decide something, ask it with ask_question as well as here: it waits for them in Agenthix. When you start or resume work, look at read_answers. If they answer you here, record it with close_question; if it no longer needs an answer, take it back with withdraw_question."] : []),
        ...offPermissionsLine(callerCtx),
      ].join('\n'),
    },
  )

  // ping and get_site_info stay wired directly (not via runOp): they touch no
  // control-plane data at all.

  server.tool('ping', {}, async () =>
    mcpOk({ pong: true, timestamp: new Date().toISOString() })
  )

  server.tool('get_site_info', {}, async () =>
    mcpOk({ status: 'standalone', mode: 'standalone' })
  )

  // Every control-plane tool's {name, description?, schema} lives in
  // toolSchemas.ts (file-size rule); every one dispatches through runOp,
  // which is what does the try/catch-and-render and the control-plane
  // registry lookup. See toolSchemas.ts's header for why a uniform
  // `runOp(name, args)` passthrough is safe even for the schemas that accept
  // a client-supplied `createdBy` no op actually reads.
  // The organisation's task types' tools are a connection's alone: no agent's tool list has them.
  for (const { name, description, schema } of [...CONTROL_PLANE_TOOLS, ...ORG_TASK_TYPE_TOOLS, ...CONNECTION_KNOWLEDGE_TOOLS, ...PLACE_ARTEFACT_TOOLS, ...QUESTION_TOOLS, ...EVENT_TOOLS, ...REPORT_TOOLS, ...WORKING_WITH_YOU_TOOLS]) {
    if (!offers(name)) continue
    const handler = async (args: unknown) => runOp(name, args)
    if (description) {
      // @ts-ignore TS2589
      server.tool(name, description, schema, handler)
    } else {
      // @ts-ignore TS2589
      server.tool(name, schema, handler)
    }
  }

  // Workforce tools (list_workforce_templates, propose_workforce_template)
  registerWorkforceTools(server, { runOp, offers })

  return server
}
