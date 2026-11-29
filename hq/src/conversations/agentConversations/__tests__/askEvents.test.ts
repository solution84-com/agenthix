import { afterEach, describe, expect, it } from 'vitest'
import { agentAskChanged } from '../askEvents'

const g = globalThis as { __wasp_io__?: unknown }
afterEach(() => { delete g.__wasp_io__ })

describe('agentAskChanged @SC-2293', () => {
  it('goes to the asking task’s room with the two ids alone', () => {
    const sent: unknown[] = []
    g.__wasp_io__ = { to: (room: string) => ({ emit: (event: string, data: unknown) => sent.push({ room, event, data }) }) }
    agentAskChanged('t1', 'ask-1')
    expect(sent).toEqual([{ room: 'task:t1', event: 'agentAskChanged', data: { taskId: 't1', askId: 'ask-1' } }])
  })

  it('is nothing while no socket server runs', () => {
    expect(() => agentAskChanged('t1', 'ask-1')).not.toThrow()
  })
})
