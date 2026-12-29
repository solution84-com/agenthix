/**
 * The agent's tools for its project's Computers (adr-0243): seeing them, joining or asking for one and letting one go.
 * What works on the one it has joined is `workTools.ts`. Served by the site's MCP server, forwarded to hq's data path
 * and answered there; declared once here so the two can't drift.
 * Every tool acts for the calling run, whose id the site fills in: hq reads the project and the person from it.
 */
import type { ToolArea } from '../harness/toolAreas.js'
import type { WorkflowToolArg } from '../workflows/agentTools.js'

export const COMPUTER_TOOL_NAMES = {
  list: 'list_computers',
  start: 'start_computer',
  release: 'release_computer',
  preview: 'preview_computer_app',
} as const
export type ComputerToolName = (typeof COMPUTER_TOOL_NAMES)[keyof typeof COMPUTER_TOOL_NAMES]

export type ComputerToolDeclaration = {
  name: ComputerToolName
  area: ToolArea
  description: string
  args: Record<string, WorkflowToolArg>
  runIdFromCaller: true
}

export const COMPUTER_TOOL_DECLARATIONS: ComputerToolDeclaration[] = [
  {
    name: COMPUTER_TOOL_NAMES.list,
    area: 'computers',
    description:
      'List this project\'s Computers: isolated Linux machines where an app is built, run and tested, shared by the ' +
      'project\'s people and agents. Answers each one\'s id and whether it is waiting (with its place in line), ' +
      'starting, running or ending, and how many the project may have at once.',
    args: {},
    runIdFromCaller: true,
  },
  {
    name: COMPUTER_TOOL_NAMES.start,
    area: 'computers',
    description:
      'Get a Computer to work on: an isolated Linux machine where you have full control, Docker and sudo included, for ' +
      'building, running and testing an app. Joins the one the project has, which is shared, or asks for one when it ' +
      'has none; a new one may wait in line for room. You then work on it with computer_run, computer_read, ' +
      'computer_edit and the other computer_ tools, in a folder and on a branch of your own. Call it once: later calls ' +
      'answer the one you have.',
    args: {
      computer: { type: 'string', optional: true, maxLength: 100, description: 'Which one to join, by its id from list_computers; or "new" for another one, only when those there will not do' },
      environment: { type: 'string', optional: true, maxLength: 40, description: 'For a new one: whose secrets and variables it has, by its name, such as Development. Needed only when the answer asks for it' },
    },
    runIdFromCaller: true,
  },
  {
    name: COMPUTER_TOOL_NAMES.release,
    area: 'computers',
    description:
      'Release one of this project\'s Computers, or take a waiting one out of the line. What is in the project\'s ' +
      'repositories there is pushed to its branch first, files not committed too; the rest of the machine is gone for ' +
      'good. Others in the project may be using it: release it only when the person asks, or when you asked for it ' +
      'yourself and are done.',
    args: { id: { type: 'string', description: 'The Computer\'s id, from list_computers', maxLength: 100 } },
    runIdFromCaller: true,
  },
  {
    name: COMPUTER_TOOL_NAMES.preview,
    area: 'computers',
    description:
      'Let the project\'s people open an app that you have running on your Computer, in their own browser. Start its ' +
      'server with computer_run first. They get an Open preview button in this conversation and on the project\'s ' +
      'Computers page. Call it once for each port.',
    args: { port: { type: 'string', description: 'The port the app answers on, on the Computer, such as 3000', maxLength: 5 } },
    runIdFromCaller: true,
  },
]

export type ComputerToolArgs = {
  list_computers: Record<string, never>
  start_computer: { computer?: string; environment?: string }
  release_computer: { id: string }
  preview_computer_app: { port: string }
}

export type AgentComputer = {
  id: string
  state: 'waiting' | 'starting' | 'running' | 'ending'
  /** While it waits: its place in the line, from 1. */
  place?: number
  /** Whose secrets and variables every command on it has; none, when it has none. */
  environment?: string
}

export type ListComputersResult = { computers: AgentComputer[]; most: number }
export type StartComputerResult =
  /** The run's conversation has it from here on. `folder`: its own there, under the home folder. */
  | { joined: true; computer: AgentComputer; folder: string; branch: string; note: string }
  | { joined: false; computers: AgentComputer[]; note: string }
export type ReleaseComputerResult = { released: boolean; note: string }
/** `page`: where people open it, on hq. */
export type PreviewComputerAppResult = { page: string; note: string }
