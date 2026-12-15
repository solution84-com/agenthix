/** An argument the tools no longer take is refused by its name, whatever sends it, never left out in silence. */
import { describe, expect, it } from 'vitest'
import { argumentsSent, refuseRetiredArguments } from '../retiredArguments'

const SAYS = 'Name the parent as `parent`. Nothing was changed.'

describe('an argument the tools no longer take @SC-2464', () => {
  it('is refused by name, set or cleared, and nothing else is', () => {
    for (const epicId of ['WEB-1', null, undefined]) expect(() => refuseRetiredArguments({ taskId: 'WEB-2', epicId })).toThrow(expect.objectContaining({ code: 'invalid', message: SAYS }))
    for (const args of [{ parent: 'WEB-1' }, { title: 'epicId' }, {}, null, undefined, 'epicId', ['epicId']]) expect(() => refuseRetiredArguments(args)).not.toThrow()
  })

  it('is looked for in what a request to the MCP endpoint sent, one call or several', () => {
    const call = (args: unknown) => ({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'list_tasks', arguments: args } })
    expect(argumentsSent(call({ epicId: 'WEB-1' }))).toEqual([{ epicId: 'WEB-1' }])
    expect(argumentsSent([call({ a: 1 }), { method: 'tools/list' }, call(undefined)])).toEqual([{ a: 1 }, undefined])
    for (const body of [undefined, null, 'x', { method: 'tools/list' }]) expect(argumentsSent(body)).toEqual([])
  })
})
