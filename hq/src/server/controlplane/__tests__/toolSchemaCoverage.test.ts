/**
 * dataApi.ts answers "Unknown operation" to any name with no schema in ALL_CONTROL_PLANE_TOOLS, so a tool a run's site
 * forwards, or an operation hq registers, without one is refused at hq's door. These tests make that a failure here.
 */
import { describe, it, expect } from 'vitest'
import { RUN_FORWARDED_DECLARED_TOOL_NAMES } from '@agenthix/core'
import { ALL_CONTROL_PLANE_TOOLS } from '../toolSchemas'
import { FIND_TOOLS_SCHEMA } from '../findToolsOp'
import { operations } from '../operations'

const withSchema = new Set([...ALL_CONTROL_PLANE_TOOLS, FIND_TOOLS_SCHEMA].map(t => t.name))

describe('hq answers every tool a run forwards from a core declaration', () => {
  it('the list is not empty', () => {
    expect(RUN_FORWARDED_DECLARED_TOOL_NAMES.length).toBeGreaterThan(30)
  })
  it.each([...RUN_FORWARDED_DECLARED_TOOL_NAMES])('%s has a schema on hq\'s data path', name => {
    expect(withSchema.has(name), `${name} has no schema in ALL_CONTROL_PLANE_TOOLS, so POST /api/v1/data refuses it`).toBe(true)
  })
  it('no tool name is declared twice', () => {
    expect(new Set(ALL_CONTROL_PLANE_TOOLS.map(t => t.name)).size).toBe(ALL_CONTROL_PLANE_TOOLS.length)
  })
})

describe('every registered operation has a schema on hq\'s data path', () => {
  it.each(Object.keys(operations))('%s', name => {
    expect(withSchema.has(name), `operation ${name} has no schema, so POST /api/v1/data answers "Unknown operation"`).toBe(true)
  })
})
