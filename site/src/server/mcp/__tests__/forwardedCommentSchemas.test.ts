/** The comment tools on a run's MCP server: offered to every run, never asking. */
import { describe, expect, it } from 'vitest'
import { runForwardedTools } from '../mcpServer'
import { COMMENT_TOOL_NAMES_FORWARDED, FORWARDED_COMMENT_TOOLS, withCommentTools } from '../forwardedCommentSchemas'

const runningContext = { runId: 'run-7', sessionId: 's1' } as never
const offered = () => {
  const { shown, folded } = runForwardedTools({ capabilityJwt: 'jwt-1', siteTools: { context: runningContext, openCode: false } })
  return [...shown.keys(), ...folded.keys()].filter(n => COMMENT_TOOL_NAMES_FORWARDED.has(n)).sort()
}

describe("the comment tools on a run's MCP server @SC-2259", () => {
  it('are the two, never asking, and one at Never stays there', () => {
    expect(offered()).toEqual(['comments_list', 'comments_reply'])
    expect(withCommentTools([]).every(p => p.state === 'always')).toBe(true)
    expect(withCommentTools([{ name: 'comments_reply', state: 'never' }]).find(p => p.name === 'comments_reply')?.state).toBe('never')
  })

  it('carry the run id from the site and take a part as an object', () => {
    const reply = FORWARDED_COMMENT_TOOLS.find(t => t.name === 'comments_reply')!
    expect(reply.runIdFromCaller).toBe(true)
    expect(Object.keys(reply.schema).sort()).toEqual(['id', 'part', 'runId', 'words'])
  })
})
