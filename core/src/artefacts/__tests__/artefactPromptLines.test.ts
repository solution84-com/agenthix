import { describe, expect, it } from 'vitest'
import { ARTEFACT_PROMPT_LINES, ARTEFACT_TOOL_NAME_SET } from '../artefactTools.js'

describe("what a run's prompt says about artefacts @SC-2243", () => {
  it('names only artefact tools the run has, and the ones that make and publish', () => {
    const named = new Set(ARTEFACT_PROMPT_LINES.match(/\bartefact_[a-z]+\b/g))
    expect([...named].sort()).toEqual(['artefact_new', 'artefact_show'])
    for (const name of named) expect(ARTEFACT_TOOL_NAME_SET.has(name)).toBe(true)
  })

  it('says to publish again after each change, and to keep short tables and diagrams inline', () => {
    expect(ARTEFACT_PROMPT_LINES).toMatch(/Publish again after each change/)
    expect(ARTEFACT_PROMPT_LINES).toMatch(/short tables and diagrams inline/)
  })

  it('points at a working folder the run writes with its file tools, not at an artefacts/ folder of its own', () => {
    expect(ARTEFACT_PROMPT_LINES).toMatch(/working folder/)
    expect(ARTEFACT_PROMPT_LINES).toMatch(/file tools/)
    expect(ARTEFACT_PROMPT_LINES).not.toMatch(/artefacts\//)
  })

  it('is one paragraph that a prompt can join with the others', () => {
    expect(ARTEFACT_PROMPT_LINES.trim()).toBe(ARTEFACT_PROMPT_LINES)
    expect(ARTEFACT_PROMPT_LINES).not.toMatch(/\n/)
  })
})
