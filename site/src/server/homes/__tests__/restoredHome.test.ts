import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const did = vi.hoisted(() => [] as unknown[])
vi.mock('../moveHome', () => ({ ask: async (machine: string, method: string, params: object) => { did.push([method, machine, params]) } }))
vi.mock('../../../agents/cluster/sweep', () => ({ dropPlace: async (_: unknown, place: string, machine: string, how: object) => { did.push(['drop', place, machine, how]) } }))
vi.mock('../placing', () => ({
  expecting: async (id: string, to: string) => { did.push(['expecting', id, to]); return async () => { did.push(['no longer']) } },
  forgetHome: async (id: string) => { did.push(['forgotten', id]) },
  homeIsNow: async (id: string, to: string, from: string | null) => { did.push(['home', id, to, from]) },
}))
vi.mock('../../hq/siteHealthReport', () => ({ reportHealthNow: () => { did.push(['report']) } }))

import { setHereForTests, type Here } from '../../../agents/cluster/here'
import { setHomeLinks, type HomeLinks } from '../homeLinks'
import { setHomes } from '../homes'
import { giveUpHome, takeRestored } from '../restoredHome'

let ready: Set<string>
const its = { projectId: 'p1', from: 'agenthix-2', to: 'agenthix-3', folders: ['projects/p1'] }
beforeEach(() => {
  did.length = 0
  ready = new Set(['agenthix-3'])
  vi.stubEnv('CLUSTER_MACHINE', 'agenthix-1')
  setHereForTests({ api: {}, site: { machine: 'agenthix-1', root: '/site' } } as unknown as Here)
  setHomeLinks({ ready: () => ready } as unknown as HomeLinks)
  setHomes({ p1: 'agenthix-2' })
})
afterEach(() => { setHomeLinks(null); setHomes({}); setHereForTests(undefined); vi.unstubAllEnvs() })

it('has the machine it was brought to take it over, and only then is that its home', async () => {
  await takeRestored(its)
  expect(did).toEqual([
    ['expecting', 'p1', 'agenthix-3'], ['drop', 'project:p1', 'agenthix-2', { lost: true }], ['move.adopt', 'agenthix-3', { projectId: 'p1', folders: ['projects/p1'], restored: true }],
    ['home', 'p1', 'agenthix-3', null], ['no longer'], ['report'],
  ])
})

it('can be brought to the first machine, which is this one', async () => {
  await takeRestored({ ...its, to: 'agenthix-1' })
  expect(did).toContainEqual(['home', 'p1', 'agenthix-1', null])
})

it.each([
  ['its machine answers again', () => { ready.add('agenthix-2') }, /answering again/],
  ['it has moved since', () => { setHomes({ p1: 'agenthix-3' }) }, /no longer its home/],
  ['the other machine is silent', () => { ready.clear() }, /is not answering/],
])('stays where it was when %s', async (_, change, why) => {
  change()
  await expect(takeRestored(its)).rejects.toThrow(why)
  expect(did).toEqual([])
})

it('refuses a request that names no project of a safe name', async () => {
  for (const bad of [null, {}, { ...its, projectId: '../x' }, { ...its, folders: [1] }]) await expect(takeRestored(bad)).rejects.toThrow(/names its machines/)
})

it('goes on without its files once they are given up, and not when its machine answers or it has moved @SC-2681', async () => {
  await giveUpHome({ projectId: 'p1', from: 'agenthix-2' })
  expect(did).toEqual([['drop', 'project:p1', 'agenthix-2', { lost: true }], ['move.setAside', 'agenthix-1', { projectId: 'p1' }], ['forgotten', 'p1'], ['report']])
  did.length = 0
  ready.add('agenthix-2')
  await expect(giveUpHome({ projectId: 'p1', from: 'agenthix-2' })).rejects.toThrow(/answering again/)
  await expect(giveUpHome({ projectId: 'p1', from: 'agenthix-3' })).rejects.toThrow(/no longer its home/)
  await expect(giveUpHome({ projectId: '../x', from: 'agenthix-2' })).rejects.toThrow(/Name the project/)
  expect(did).toEqual([])
})
