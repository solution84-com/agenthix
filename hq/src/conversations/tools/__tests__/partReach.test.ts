/**
 * A main turn's tools cut where they run (the unit's collaboration spec, section 6; security rules 4 and 15): a call
 * from a turn in a part reaches only the places every reader of the part can access, and is refused at the check that
 * lets it into any other place, before it reads or changes anything there. Handing work off is not cut.
 */
import { describe, expect, it, vi } from 'vitest'
import { conversationTools } from '../../work/registry'
import type { ToolCallOutcome } from '../../contract'
import { partFilterFrom, WHOLE } from '../../members/parts'
import type { AccessByPerson } from '../../members/rule'
import { toolsForPart } from '../../coordinator/partTools'
import { HANDOFF_TOOLS, placesEveryoneAccesses, reachOfCall } from '../partReach'
import { OUTSIDE_PART, narrowedToCut, noteProjectRead, notePersonRead, placesCut, readingPlaces, withinPlaces } from '../../placesRead'
import { ControlPlaneError } from '../../../server/controlplane/types'

const [START_WORK, CREATE_TASK, RUN_TASK] = ['start_work', 'create_task', 'run_task']
import { turnCapability } from '../../../server/controlplane/__tests__/turnFixtures'

const STOREFRONT = 'project:storefront'
const PAYMENTS = 'project:payments'
const everyPlace: Record<string, string[]> = {
  sam: ['person:sam', STOREFRONT, PAYMENTS],
  mia: ['person:mia', STOREFRONT],
}
const accessible = async (person: string) => everyPlace[person] ?? []
const people = (map: Record<string, string[]>): AccessByPerson => new Map(Object.entries(map).map(([id, places]) => [id, new Set(places)]))
/** The main part of Sam and Mia's conversation, whose reach is what both can access. */
const askOf = (readers: string[]) => async () => people(Object.fromEntries(readers.map(r => [r, everyPlace[r]!])))
const shared = partFilterFrom(null, people({ sam: [STOREFRONT, PAYMENTS], mia: [STOREFRONT] }), askOf(['sam', 'mia']), readers => placesEveryoneAccesses(readers, accessible))
const samsChannel = partFilterFrom('ch-pay', people({ sam: [STOREFRONT, PAYMENTS] }), askOf(['sam']), readers => placesEveryoneAccesses(readers, accessible))
const capability = turnCapability({ turnId: 'turn-1', actingUserId: 'sam' })
const options = { waitLimitMs: 1, signal: new AbortController().signal, mailbox: { operationSettled: vi.fn() } }

/** A control-plane write as it is built: the scope check notes the project first, then the change is made. */
function updateTaskIn(projectId: string, changed: string[]) {
  return vi.fn(async (): Promise<ToolCallOutcome> => {
    const { result, read } = await readingPlaces(async () => {
      noteProjectRead(projectId)
      changed.push(projectId)
      return 'updated'
    })
    return { status: 'done', operationId: 'op-1', result, sourcePlaces: read }
  })
}

describe('a part reaches only what every reader of it can access @SC-2284', () => {
  it('is the places both Sam and Mia can access, in the main part', async () => {
    expect([...(await placesEveryoneAccesses(['sam', 'mia'], accessible))]).toEqual([STOREFRONT])
    expect([...(await reachOfCall('list_tasks', shared))!]).toEqual([STOREFRONT])
  })

  it('is all of Sam\'s, in a channel only Sam reads', async () => {
    expect([...(await reachOfCall('list_tasks', samsChannel))!].sort()).toEqual(everyPlace.sam!.slice().sort())
  })

  it('is no place for a part nobody reads, or one made without its reach', async () => {
    expect((await placesEveryoneAccesses([], accessible)).size).toBe(0)
    expect((await reachOfCall('list_tasks', partFilterFrom(null, people({ sam: [] }))))!.size).toBe(0)
  })

  it('is not cut where nothing is cut, nor for a tool that hands work off', async () => {
    expect(await reachOfCall('list_tasks', WHOLE)).toBeNull()
    for (const tool of [START_WORK, CREATE_TASK, RUN_TASK]) expect(await reachOfCall(tool, shared)).toBeNull()
    expect([...HANDOFF_TOOLS].sort()).toEqual([CREATE_TASK, RUN_TASK, START_WORK].sort())
    // Each is a tool of the conversation's own, so a renamed one fails here rather than being cut.
    const own = conversationTools().map(t => t.name)
    for (const tool of HANDOFF_TOOLS) expect(own).toContain(tool)
  })
})

describe('the cut holds where a call runs', () => {
  it('refuses a note of a place outside it, and notes nothing', async () => {
    const { read } = await readingPlaces(() => withinPlaces(new Set([STOREFRONT]), async () => {
      noteProjectRead('storefront')
      expect(() => noteProjectRead('payments')).toThrow(ControlPlaneError)
      expect(() => notePersonRead('sam')).toThrow(OUTSIDE_PART)
      return null
    }))
    expect(read).toEqual([STOREFRONT])
  })

  it('narrows a list of projects to it, and leaves one uncut alone', async () => {
    const where = { name: 'x' }
    expect(narrowedToCut(where)).toBe(where)
    expect(placesCut()).toBeNull()
    await withinPlaces(new Set([STOREFRONT, 'person:sam']), async () => {
      expect(narrowedToCut(where)).toEqual({ AND: [where, { id: { in: ['storefront'] } }] })
    })
    await withinPlaces(null, async () => expect(placesCut()).toBeNull())
  })

  it('runs a call given no cut uncut, even inside an earlier one: a handoff from a turn started in a cut call', async () => {
    await withinPlaces(new Set([STOREFRONT]), async () => {
      await withinPlaces(null, async () => {
        expect(placesCut()).toBeNull()
        expect(() => noteProjectRead('payments')).not.toThrow()
      })
      expect(() => noteProjectRead('payments')).toThrow(OUTSIDE_PART)
    })
  })

  it('reaches work the call leaves running after it returns', async () => {
    let later: Promise<unknown> = Promise.resolve()
    await withinPlaces(new Set([STOREFRONT]), async () => {
      later = (async () => { await new Promise(r => setTimeout(r, 1)); noteProjectRead('payments') })()
    })
    await expect(later).rejects.toThrow(OUTSIDE_PART)
  })
})

describe('a main turn\'s tools cut where they run', () => {
  it('refuses a change in Payments from the main part before it is made', async () => {
    const changed: string[] = []
    const tools = toolsForPart({ toolsFor: async () => [], call: async () => updateTaskIn('payments', changed)() }, shared)
    const outcome = await tools.call(capability, { id: 'c1', name: 'update_task', input: { taskId: 'PAY-1' } }, options)
    expect(outcome).toMatchObject({ status: 'refused' })
    expect((outcome as { reason: string }).reason).toContain(OUTSIDE_PART)
    expect(changed).toEqual([])
  })

  it('makes it where every reader can access the place, and in Payments\' own channel', async () => {
    const changed: string[] = []
    const main = toolsForPart({ toolsFor: async () => [], call: async () => updateTaskIn('storefront', changed)() }, shared)
    expect(await main.call(capability, { id: 'c1', name: 'update_task', input: {} }, options)).toMatchObject({ status: 'done' })
    const channel = toolsForPart({ toolsFor: async () => [], call: async () => updateTaskIn('payments', changed)() }, samsChannel)
    expect(await channel.call(capability, { id: 'c2', name: 'update_task', input: {} }, options)).toMatchObject({ status: 'done' })
    expect(changed).toEqual(['storefront', 'payments'])
  })

  it('cuts a call named through use_tool the same way', async () => {
    const changed: string[] = []
    const tools = toolsForPart({ toolsFor: async () => [], call: async () => updateTaskIn('payments', changed)() }, shared)
    const outcome = await tools.call(capability, { id: 'c1', name: 'use_tool', input: { name: 'update_task', input: {} } }, options)
    expect(outcome).toMatchObject({ status: 'refused' })
    expect(changed).toEqual([])
  })

  it('lets a main turn hand work to Payments for Sam: start_work, create_task and run_task are not cut', async () => {
    for (const name of [START_WORK, CREATE_TASK, RUN_TASK]) {
      const call = vi.fn(async (): Promise<ToolCallOutcome> => {
        noteProjectRead('payments')
        return { status: 'accepted', operationId: 'op-1' }
      })
      const outcome = await toolsForPart({ toolsFor: async () => [], call }, shared).call(capability, { id: 'c1', name, input: {} }, options)
      expect(outcome).toEqual({ status: 'accepted', operationId: 'op-1' })
    }
  })

  it('still withholds a result read from a place a reader lost meanwhile', async () => {
    const tools = toolsForPart({ toolsFor: async () => [], call: async () => ({ status: 'done', operationId: 'op', result: 'x', sourcePlaces: [PAYMENTS] }) }, shared)
    expect(await tools.call(capability, { id: 'c1', name: 'list_tasks', input: {} }, options)).toMatchObject({ status: 'refused' })
  })

  it('lets another refusal of the control plane through as the tool gives it', async () => {
    const tools = toolsForPart({ toolsFor: async () => [], call: async () => { throw new ControlPlaneError('invalid', 'bad args') } }, shared)
    await expect(tools.call(capability, { id: 'c1', name: 'list_tasks', input: {} }, options)).rejects.toThrow('bad args')
  })
})
