import { describe, expect, it } from 'vitest'
import { COMPUTER_TOOL_DECLARATIONS, COMPUTER_TOOL_NAMES, type ComputerToolArgs, type ComputerToolName } from '../agentTools.js'

// Every tool has its arguments' type, and no other name does.
const argsForEveryTool: [Exclude<ComputerToolName, keyof ComputerToolArgs>] extends [never] ? true : never = true
const noOtherArgs: [Exclude<keyof ComputerToolArgs, ComputerToolName>] extends [never] ? true : never = true
void [argsForEveryTool, noOtherArgs]

const ARGS = { list_computers: [], start_computer: ['computer', 'environment'], release_computer: ['id'], preview_computer_app: ['port'] }

describe("the agent's tools for Computers", () => {
  it('declares each once, and the agent never names its run or its project', () => {
    expect(COMPUTER_TOOL_DECLARATIONS.map(t => t.name).sort()).toEqual(Object.values(COMPUTER_TOOL_NAMES).sort())
    for (const t of COMPUTER_TOOL_DECLARATIONS) {
      expect(t.runIdFromCaller, t.name).toBe(true)
      expect(Object.keys(t.args), t.name).toEqual(ARGS[t.name])
    }
  })
})
