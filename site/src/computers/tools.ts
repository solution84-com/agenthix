/**
 * The tools an agent works on its Computer with (core's workTools.ts), served by the Site itself to every harness alike.
 * The run's gate has decided the call by now (server/mcp/mcpCallGate.ts). hq says which Computer the run's conversation
 * has joined, and the Computer does the rest.
 */
import { randomUUID } from 'node:crypto'
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z, type ZodTypeAny } from 'zod'
import {
  COMPUTER_IN_USE, COMPUTER_LONGEST_WAIT, COMPUTER_TOOL_NAMES, COMPUTER_WORK_TOOLS, type ComputerInUse, type ComputerWorkArg, type ComputerWorkToolName,
} from '@agenthix/core'
import { gateRunStopped, untilGateRunStopped } from '../agents/runtime/toolGateRuns'
import { callHqData, HqDataError } from '../server/hq/dataClient'
import { askComputer } from './ask'

/** Between two looks at a Computer that is starting, and how long a call waits for one. */
const LOOK_MS = 3_000
const START_WAIT_MS = 180_000
/** hq's answer is good for this long: each call that asks makes another trip. */
const GOOD_FOR_MS = 15_000
/** Beside what the call itself waits for: the first makes the work's folder. */
const ANSWER_MS = 45_000

export type ComputerCaller = { runId: string; sessionId: string }
export type ComputerToolDeps = {
  inUse: (caller: ComputerCaller) => Promise<ComputerInUse>
  ask: typeof askComputer
  pause: (ms: number) => Promise<void>
}
type Has = Extract<ComputerInUse, { computerId: string }>
type Answer = { content: { type: 'text'; text: string }[]; isError?: true }

const said = (text: string): Answer => ({ content: [{ type: 'text', text }] })
const refused = (text: string): Answer => ({ content: [{ type: 'text', text }], isError: true })

const known = new Map<string, { has: Has; until: number }>()
/** What it joined may have changed. Known by run: the next one in the session may be for someone else, who asks for themself. */
export const forgetComputerOf = (runId: string): void => { known.delete(runId) }

const NONE = `You have no Computer. Call ${COMPUTER_TOOL_NAMES.start} first, unless the person said no to it.`
const waiting = (place?: number) => `Your Computer is waiting for room${place ? `, number ${place} in line` : ''}; agents' runs go first. Nothing was done. Do what does not need it; if nothing is left, say in your last message that you wait for it, and end your turn.`

async function ready(caller: ComputerCaller, deps: ComputerToolDeps): Promise<Has | string> {
  const kept = known.get(caller.runId)
  if (kept && kept.until > Date.now()) return kept.has
  for (const until = Date.now() + START_WAIT_MS; ;) {
    const has = await deps.inUse(caller)
    if (has.computerId === null) return NONE
    if (has.state === 'running') {
      for (const [run, k] of known) if (k.until <= Date.now()) known.delete(run)
      known.set(caller.runId, { has, until: Date.now() + GOOD_FOR_MS })
      return has
    }
    if (has.state === 'waiting') return waiting(has.place)
    if (has.state === 'ending') return 'Your Computer is being released, so nothing was done. Its work is pushed to Agenthix first.'
    if (gateRunStopped(caller.runId)) return 'This turn has been stopped.'
    if (Date.now() > until) return 'Your Computer is still starting. Nothing was done. Try again in a minute.'
    await deps.pause(LOOK_MS)
  }
}

type Told = { refused?: unknown; note?: unknown; text?: unknown; output?: unknown; command?: unknown; running?: unknown; exit?: unknown; seconds?: unknown }
function inWords(answer: unknown): Answer {
  const a = (answer && typeof answer === 'object' ? answer : {}) as Told
  if (typeof a.refused === 'string') return refused(a.refused)
  const note = typeof a.note === 'string' ? `\n[${a.note}]` : ''
  if (typeof a.output !== 'string') return said(`${typeof a.text === 'string' ? a.text : 'The Computer gave an answer that does not read.'}${note}`)
  const end = a.running ? `still running after ${a.seconds} s; its id is ${a.command}` : `ended after ${a.seconds} s, exit ${a.exit}`
  return said(`${a.output}\n[${end}]${note}`)
}

const STOPPED = Symbol('stopped')
const waitOf = (args: Record<string, unknown>, otherwise: number) => Math.min(Math.max(typeof args.waitSeconds === 'number' ? args.waitSeconds : otherwise, 0), COMPUTER_LONGEST_WAIT)

export async function useComputer(name: ComputerWorkToolName, args: Record<string, unknown>, caller: ComputerCaller, deps: ComputerToolDeps): Promise<Answer> {
  const has = await ready(caller, deps)
  if (typeof has === 'string') return refused(has)
  const { ask } = COMPUTER_WORK_TOOLS[name]
  const id = randomUUID()
  const want = (what: string, given: Record<string, unknown>, within: number, by: string = randomUUID()) =>
    deps.ask({ computerId: has.computerId, ask: what, args: { ...given, work: has.work }, withinMs: within, id: by })
  const waits = name === 'computer_run' ? waitOf(args, 120) : name === 'computer_command' ? waitOf(args, 60) : 60
  const still = name === 'computer_run' ? ` The command may be running there all the same: ask computer_command about ${id}.` : ''
  let answer: unknown
  try {
    answer = await untilGateRunStopped<unknown>(caller.runId, want(ask, args, waits * 1000 + ANSWER_MS, id), STOPPED)
  } catch {
    return refused(`The Site lost its connection to your Computer.${still}`)
  }
  if (answer === STOPPED) {
    // As a person's Ctrl-C would, what the run was waiting for ends with it. A server it had left running stays.
    if (name === 'computer_run') void want('command', { id, stop: true }, 30_000).catch(() => {})
    return refused('This turn has been stopped.')
  }
  if (answer === null || answer === undefined) {
    forgetComputerOf(caller.runId)
    return refused(`Your Computer did not answer.${still} It may be busy, or gone: list_computers says.`)
  }
  return inWords(answer)
}

const real: Omit<ComputerToolDeps, 'inUse'> = {
  ask: askComputer,
  pause: ms => new Promise((resolve) => { setTimeout(resolve, ms) }),
}

const TYPES = { string: () => z.string(), number: () => z.number(), boolean: () => z.boolean() }
const argSchema = ({ type, description, optional }: ComputerWorkArg): ZodTypeAny => {
  const its = TYPES[type]().describe(description)
  return optional ? its.optional() : its
}

/** `caller`: null while no turn of the conversation runs, when nothing is done. */
export function registerComputerTools(server: McpServer, { caller, capabilityJwt }: { caller: ComputerCaller | null; capabilityJwt: string }): void {
  const deps: ComputerToolDeps = { ...real, inUse: async ({ runId }) => await callHqData(COMPUTER_IN_USE, { runId }, capabilityJwt) as ComputerInUse }
  for (const [name, { description, args }] of Object.entries(COMPUTER_WORK_TOOLS)) {
    const schema = Object.fromEntries(Object.entries(args as Record<string, ComputerWorkArg>).map(([k, a]) => [k, argSchema(a)]))
    server.tool(name, description, schema, async (given: Record<string, unknown>) => {
      if (!caller) return refused('No turn of this conversation is running, so nothing was done.')
      try {
        return await useComputer(name as ComputerWorkToolName, given, caller, deps)
      } catch (err) {
        if (err instanceof HqDataError) return refused(err.message)
        throw err
      }
    })
  }
}
