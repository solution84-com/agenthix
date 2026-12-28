/** The artefact tools on a run's MCP server: offered to every run, never asking. */
import { describe, expect, it } from 'vitest'
import { runForwardedTools } from '../mcpServer'
import { ARTEFACT_TOOL_NAMES_FORWARDED, WITHHELD_FROM_READ_ONLY_RUNS, withArtefactTools } from '../forwardedArtefactSchemas'

const runningContext = { runId: 'run-7', sessionId: 's1' } as never
const opts = () => ({ capabilityJwt: 'jwt-1', siteTools: { context: runningContext, openCode: false } })
const offered = () => {
  const { shown, folded } = runForwardedTools(opts())
  return [...shown.keys(), ...folded.keys()].filter(n => ARTEFACT_TOOL_NAMES_FORWARDED.has(n)).sort()
}

describe("the artefact tools on a run's MCP server", () => {
  it('are all six, each acting for the calling run and never asking', () => {
    expect(offered()).toEqual(
      ['artefact_copy', 'artefact_delete', 'artefact_list', 'artefact_new', 'artefact_open', 'artefact_show'])
    const perms = withArtefactTools([{ name: 'artefact_show', state: 'ask' }], 'rw')
    expect(perms.filter(p => p.name.startsWith('artefact_')).every(p => p.state === 'always')).toBe(true)
  })

  it("leaves one an agent's settings put at Never there", () => {
    const perms = withArtefactTools([{ name: 'artefact_copy', state: 'never' }], 'rw')
    expect(perms.find(p => p.name === 'artefact_copy')?.state).toBe('never')
    expect(perms.filter(p => p.state === 'always')).toHaveLength(5)
  })

  it('puts the working-copy tools and both copies at Never for a run whose role only reads, and keeps artefact_list', () => {
    expect([...WITHHELD_FROM_READ_ONLY_RUNS].sort())
      .toEqual(['artefact_copy', 'artefact_delete', 'artefact_new', 'artefact_open', 'artefact_show', 'attachment_copy', 'publish_artefact', 'write_status'])
    const perms = withArtefactTools([{ name: 'Read', state: 'always' }, { name: 'artefact_show', state: 'always' }], 'ro')
    for (const name of WITHHELD_FROM_READ_ONLY_RUNS) {
      expect(perms.filter(p => p.name === name), name).toEqual([{ name, state: 'never' }])
    }
    expect(perms.find(p => p.name === 'artefact_list')?.state).toBe('always')
    expect(perms.find(p => p.name === 'Read')?.state).toBe('always')
  })

  it('withholds them from a read-only run, and from no read-write run', () => {
    const ro = withArtefactTools([{ name: 'attachment_copy', state: 'always' }], 'ro')
    expect(ro.find(p => p.name === 'attachment_copy')?.state).toBe('never')
    const rw = withArtefactTools([], 'rw')
    expect(rw.filter(p => p.state === 'never')).toEqual([])
  })

  it("are not listed on a read-only run's MCP server, which still lists artefact_list", () => {
    const { shown, folded } = runForwardedTools({ ...opts(), disabledTools: new Set(WITHHELD_FROM_READ_ONLY_RUNS) })
    expect([...shown.keys(), ...folded.keys()].filter(n => ARTEFACT_TOOL_NAMES_FORWARDED.has(n)).sort())
      .toEqual(['artefact_list'])
  })
})
