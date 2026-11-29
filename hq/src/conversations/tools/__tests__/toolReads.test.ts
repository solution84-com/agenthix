/**
 * Every tool an agent can call says how its reads are named (tools/toolReads.ts; adr-0206): with shared
 * conversations, whether a reply or a result is kept from a member rests on hq knowing every place a call read. A
 * tool added to any registry and not placed there fails here, and is not run where a turn is cut to a part
 * (coordinator/__tests__/partTools.test.ts).
 */
import { describe, expect, it } from 'vitest'
import { FIND_TOOLS, USE_TOOL } from '@agenthix/core'
import { operations } from '../../../server/controlplane/operations'
import { CONTROL_PLANE_TOOLS, WORKFORCE_TOOLS } from '../../../server/controlplane/toolSchemas'
import { isTurnTool } from '../../../server/controlplane/turnCaller'
import { conversationTools } from '../../work/registry'
import { LISTENER_TOOLS } from '../../voice/listener/tools'
import { LEAN_TOOLS } from '../leanTaskTools'
import { LISTENER_TOOL_READS, RUN_ONLY_READS, RUN_READ_KINDS, TOOL_READS, TOOL_READ_KINDS, readsOf } from '../toolReads'

const controlPlaneTurnTools = [...CONTROL_PLANE_TOOLS, ...WORKFORCE_TOOLS].map(t => t.name).filter(isTurnTool)
const ownTools = conversationTools().map(t => t.name)
const leanTools = LEAN_TOOLS.map(t => t.name)
/** Every name a turn's call can carry to the tool adapter. */
const turnTools = [...new Set([...controlPlaneTurnTools, ...ownTools, ...leanTools, FIND_TOOLS, USE_TOOL])]
const placed = (table: object, name: string) => Object.prototype.hasOwnProperty.call(table, name)

describe('every tool a turn can call', () => {
  it('finds the registries it walks, so an emptied import does not pass it silently', () => {
    expect(controlPlaneTurnTools).toContain('list_tasks')
    expect(ownTools).toEqual(expect.arrayContaining(['start_work', 'recall', 'search_knowledge', 'expand', 'ledger', 'suggest_place']))
    expect(leanTools).toContain('plan_task')
  })

  it.each(turnTools)('%s says how its reads are named', name => {
    expect(TOOL_READ_KINDS).toContain(readsOf(name))
  })

  it('places no tool that is not registered: a removed tool leaves the table', () => {
    expect(Object.keys(TOOL_READS).filter(name => !turnTools.includes(name))).toEqual([])
  })

  it('reads a name that is on every object as no tool', () => {
    expect(readsOf('constructor')).toBeNull()
    expect(readsOf('toString')).toBeNull()
  })
})

describe('every operation a run reaches on the data path', () => {
  const runOnly = Object.keys(operations).filter(name => !isTurnTool(name))

  it.each(Object.keys(operations))('%s is placed', name => {
    if (isTurnTool(name)) expect(TOOL_READ_KINDS).toContain(readsOf(name))
    else expect(RUN_READ_KINDS).toContain(placed(RUN_ONLY_READS, name) ? RUN_ONLY_READS[name] : null)
  })

  it('places no operation that is gone, and none a turn may call', () => {
    expect(Object.keys(RUN_ONLY_READS).filter(name => !runOnly.includes(name))).toEqual([])
  })
})

describe("the light model's tools while a person speaks", () => {
  it('are each placed, and read nothing', () => {
    expect(Object.keys(LISTENER_TOOL_READS).sort()).toEqual([...LISTENER_TOOLS].sort())
  })
})
