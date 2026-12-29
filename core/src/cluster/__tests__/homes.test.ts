import { describe, expect, it } from 'vitest'
import { clusterFilesAddress, clusterSiteAddress, CLUSTER_SITE_ADDRESS } from '../../ports/ports.js'
import { homeFolder, homesList, machineNumber, parseHomes, parseHomesPlan } from '../files.js'

describe("where a machine's projects are", () => {
  it("is the Site's folder on its first machine, and beside it for every other", () => {
    expect(homeFolder('/srv/data', 'agenthix-1', 'agenthix-1')).toBe('/srv/data')
    expect(homeFolder('/srv/data', 'agenthix-1', 'agenthix-12')).toBe('/srv/data-homes/agenthix-12')
  })

  it('gives each machine addresses no other has', () => {
    const all = Array.from({ length: 64 }, (_, i) => machineNumber(`agenthix-${i + 1}`)).flatMap(n => [clusterFilesAddress(n), clusterSiteAddress(n)])
    expect(new Set(all).size).toBe(128)
    expect(clusterSiteAddress(1)).toBe(CLUSTER_SITE_ADDRESS)
    for (const no of ['agenthix', 'agenthix-0', 'agenthix-65', 'agenthix-100']) expect(() => machineNumber(no), no).toThrow()
  })

  it('names the machines that hold projects, or says that it could not tell', () => {
    const all = { machines: { 'b-2': ['p1', 'p2'] }, cannotLeave: [{ machine: 'b-2', asked: 'now', why: 'room' as const }, { machine: 'b-3', asked: 'then', why: 'full' as const, project: 'p1' }],
      moving: { project: 'p1', from: 'b-2', to: 'b-1', waitsFor: 'workflow' as const, locked: { at: '2026-12-27T10:00:00.000Z', for: 'copy' as const } }, left: { 'b-3': ['p4'] } }
    expect(parseHomes(homesList(all))).toEqual(all)
    expect(parseHomes('{"format":2,"machines":{},"cannotLeave":[{"why":"other"},null],"moving":{"project":1},"left":[]}')).toEqual({ machines: {} })
    for (const no of ['', '{}', '{"format":1,"machines":["a-1"]}', '{"format":2,"machines":[]}', '{"format":2,"machines":{"../x":[]}}', '{"format":2,"machines":{"a-1":[1]}}']) expect(parseHomes(no), no).toBeNull()
  })

  it('takes a plan of where they would go only when all of it reads', () => {
    const plan = { fits: true, projects: [{ id: 'p1', bytes: 5, to: 'b-2' }] }
    expect(parseHomesPlan(plan)).toEqual(plan)
    for (const no of [null, {}, { fits: true }, { ...plan, projects: [{ id: 'p1', bytes: -1, to: null }] }, { ...plan, projects: [{ id: 'p1', bytes: 1, to: '../x' }] }]) expect(parseHomesPlan(no)).toBeNull()
  })
})
