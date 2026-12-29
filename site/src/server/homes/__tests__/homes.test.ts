import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { assertOurs, awayHomeOf, awayMachinesInUse, isOurs, NotThisProcess, ourOwners, ourSessions, setHomes } from '../homes'
import { choose } from '../placing'

const project = (ownerId: string) => ({ ownerType: 'project', ownerId })
const person = { ownerType: 'user', ownerId: 'p2' }

beforeEach(() => {
  vi.stubEnv('CLUSTER_MACHINE', 'agenthix-1')
  setHomes({ p1: 'agenthix-1', p2: 'agenthix-2', p3: 'agenthix-3' })
})
afterEach(() => { vi.unstubAllEnvs(); setHomes({}) })
const asHome = () => { vi.stubEnv('CLUSTER_MACHINE', 'agenthix-2'); vi.stubEnv('CLUSTER_SITE_LINK', '10.43.0.20:4202') }

it("has the Site's own process work for every owner that no other machine keeps @SC-2637", () => {
  expect([project('p1'), project('p2'), project('new'), person, null].map(isOurs)).toEqual([true, false, true, true, true])
  expect(awayHomeOf(project('p2'))).toBe('agenthix-2')
  expect(awayMachinesInUse().sort()).toEqual(['agenthix-2', 'agenthix-3'])
  expect(() => assertOurs(project('p2'))).toThrow(NotThisProcess)
})

it("has another machine's process work for that machine's projects and nothing else @SC-2637", () => {
  asHome()
  expect([project('p1'), project('p2'), project('p3'), project('new'), person, null].map(isOurs)).toEqual([false, true, false, false, false, false])
})

it('asks the database for the same owners, and leaves none to two processes or to neither @SC-2637', () => {
  expect(ourSessions()).toEqual({ OR: [{ primaryOwnerType: null }, { primaryOwnerType: { not: 'project' } }, { primaryOwnerId: { notIn: ['p2', 'p3'] } }] })
  asHome()
  expect(ourOwners()).toEqual({ ownerType: 'project', ownerId: { in: ['p2'] } })
  setHomes({})
  expect(ourOwners()).toEqual({ ownerType: 'project', ownerId: { in: [] } })
  vi.stubEnv('CLUSTER_SITE_LINK', '')
  expect(ourOwners()).toEqual({})
})

it('gives a new project to the machine with the most room, and among like ones to that with the fewest projects @SC-2637', () => {
  const of = (machine: string, freeBytes: number, projects = 0, freePart = 0.5) => ({ machine, freeBytes, projects, freePart })
  expect(choose([of('a', 100), of('b', 500), of('c', 300)])).toBe('b')
  expect(choose([of('a', 500, 4), of('b', 460, 1), of('c', 300, 0)])).toBe('b')
  expect(choose([of('a', 900, 0, 0.19), of('b', 100, 9)])).toBe('b')
  expect(choose([of('a', 900, 0, 0.1)])).toBeNull()
  expect(choose([])).toBeNull()
})
