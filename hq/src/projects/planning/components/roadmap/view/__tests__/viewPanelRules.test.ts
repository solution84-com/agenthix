/** The View panel's rules: where it is, what Milestones from offers and finds, and what its filters say (roadmap.md RD5a to RD5c). */
import { describe, expect, it } from 'vitest'
import { listed } from '../../../../__tests__/roadmapFixtures'
import { chosenFrom, howMany, offeredFrom, type FromWorld } from '../fromChoices'
import { FIRST_VIEW, readKeptView, roomToDock, viewPlace, writeKeptView, type KeptView } from '../viewPanelState'
import { filterRows, filtersSaid, setTo, withTicked } from '../viewWords'

describe('where it is @SC-2480', () => {
  const at = (kept: Partial<KeptView>, where: Partial<Parameters<typeof viewPlace>[1]> = {}) => viewPlace({ ...FIRST_VIEW, ...kept }, { phone: false, room: true, sheet: false, ...where })
  it('is closed the first time, docks when opened, and floats where there is no room until there is', () => {
    expect([at({}), at({ open: true }), at({ open: true }, { room: false }), at({ open: true, away: true }, { room: false }), at({ open: true, away: true })]).toEqual([null, 'docked', 'floating', null, 'docked'])
    expect([at({ open: true, docked: false }), at({ open: true, docked: false }, { room: false })]).toEqual(['floating', 'floating'])
  })
  it('on a phone is a sheet its button opens, whatever was left open elsewhere', () => {
    expect([at({ open: true }, { phone: true }), at({ open: true, docked: false }, { phone: true }), at({}, { phone: true, sheet: true })]).toEqual([null, null, 'sheet'])
  })
  it('has room while the roadmap keeps 600 px beside it', () => {
    expect([roomToDock(864), roomToDock(863), roomToDock(0)]).toEqual([true, false, true])
  })
  it('is kept as it was left', () => {
    const held = new Map<string, string>(), storage = { getItem: (k: string) => held.get(k) ?? null, setItem: (k: string, v: string) => { held.set(k, v) } }
    expect(readKeptView(storage)).toEqual(FIRST_VIEW)
    for (const open of [true, false]) for (const docked of [true, false]) for (const away of [true, false]) {
      writeKeptView(storage, { open, docked, away })
      expect(readKeptView(storage)).toEqual({ open, docked, away })
    }
    held.set([...held.keys()][0]!, 'nonsense')
    expect(readKeptView(storage)).toEqual(FIRST_VIEW)
  })
})

const space = (key: string, name: string, projectIds: string[], kind: 'TEAM' | 'PERSON' = 'TEAM') => ({ id: key, key, name, kind, projectIds })
const project = (key: string, name: string, over = {}) => listed({ id: key.toLowerCase(), key, name, ...over })
const PROJECTS = [
  project('ME', 'ana', { personalSpace: true }), project('SALES', 'Bread for cafes'), project('PORTAL', 'Bready or not'), project('KIT', 'Bread-kit launch', { isMember: false }), project('VANS', 'Delivery vans'),
]
const world: FromWorld = { projects: PROJECTS, only: null, spaces: [space('person-u1', 'Your space', ['me'], 'PERSON'), space('planning', 'Planning', ['sales', 'vans']), space('shop', 'Shop', ['portal']), space('research', 'Bread research', ['kit'])] }
const said = (text: string, pins: string[] = [], recent: string[] | null = [], w = world) =>
  offeredFrom(w, text, pins.map(itemId => ({ kind: 'PROJECT', itemId })), recent).map(g => [g.title, g.choices.map(c => [c.name, c.beside].filter(Boolean).join(' · '))])

describe('Milestones from @SC-2479', () => {
  it('before anything is typed offers their spaces, the projects they pinned or opened last, and those out of sight as one', () => {
    expect(said('', ['vans'], ['portal', 'vans'])).toEqual([
      ['Your spaces', ['Your space · 1 project', 'Planning · 2 projects', 'Shop · 1 project']], ['Pinned and recent projects', ['Delivery vans · Planning', 'Bready or not · Shop']], ['', ["Projects you can't see"]],
    ])
    expect(said('', [], null).map(g => g[0])).toEqual(['Your spaces', ''])
  })
  it('finds spaces and projects by name, A to Z, whoever is in them', () => {
    expect(said('brea')).toEqual([['Spaces', ['Bread research · 1 project']], ['Projects', ['Bread for cafes · Planning', 'Bread-kit launch · Bread research', 'Bready or not · Shop']]])
    expect(said(' YOUR ')).toEqual([['Spaces', ['Your space · 1 project']]])
    expect(said('see')).toEqual([['', ["Projects you can't see"]]])
    expect(said('nothing like it')).toEqual([])
  })
  it('says what is chosen by name, and one nobody has as its key, whether or not it is there', () => {
    expect(chosenFrom(world, ['space:shop', 'SALES', 'yours', 'unseen', 'NOPE', 'space:nope']).map(c => [c.name, !!c.isSpace])).toEqual([
      ['Shop', true], ['Bread for cafes', false], ['Your space', true], ["Projects you can't see", false], ['NOPE', false], ['nope', true],
    ])
    expect(howMany(world)).toBe(5)
  })
  it('in one project’s roadmap offers it and those whose milestones its tasks are in', () => {
    const one: FromWorld = { ...world, only: { id: 'sales', listed: [PROJECTS[1]!, PROJECTS[4]!] } }
    expect(said('', [], [], one)).toEqual([['', ['This project']], ['Other projects', ['Delivery vans']], ['', ["Projects you can't see"]]])
    expect(said('van', [], [], one)).toEqual([['Other projects', ['Delivery vans']]])
    expect([howMany(one), chosenFrom(one, ['SALES'])[0]!.name]).toEqual([2, 'This project'])
  })
})

describe('the filters of cards @SC-2479', () => {
  const options = {
    statuses: [{ id: 'TODO:To do', name: 'To do', state: 'TODO' as const }, { id: 'TODO:Review', name: 'Review', state: 'TODO' as const }, { id: 'IN_PROGRESS:Review', name: 'Review', state: 'IN_PROGRESS' as const }],
    agents: [{ id: 'a1', name: 'Kernel' }, { id: 'a2', name: 'Ada' }],
  }
  it('offer what there is, tell two statuses of one name apart, and have no Agent where there is none to ask of', () => {
    const rows = filterRows(options, {})
    expect(rows.map(r => r.label)).toEqual(['Status', 'Agent', 'Priority', 'Needs attention'])
    expect(rows[0]!.choices.map(c => [c.name, c.beside])).toEqual([['To do', undefined], ['Review', 'To do'], ['Review', 'In progress']])
    expect(filterRows({ ...options, agents: [] }, {}).map(r => r.label)).toEqual(['Status', 'Priority', 'Needs attention'])
  })
  it('keep one that was chosen and no card has, so it can be taken off', () => {
    const rows = filterRows({ statuses: [], agents: [] }, { statuses: ['DONE:Signed, sealed'], agentIds: ['gone'] })
    expect(rows.slice(0, 2).map(r => r.choices.map(c => c.name))).toEqual([['Signed, sealed'], ['An agent not on this roadmap']])
  })
  it('say what they are set to', () => {
    expect([setTo([]), setTo(['High']), setTo(['High', 'Medium']), setTo(['Ada', 'Kernel', 'Lin'])]).toEqual(['Any', 'High', 'High, Medium', '3 chosen'])
  })
  it('are said in one line, a part for each that is on', () => {
    const line = (f: Parameters<typeof filterRows>[1], from: string[] = []) => filtersSaid(f, filterRows(options, f), from)
    expect(line({ priorities: ['MEDIUM', 'HIGH'] }, ['Shop', 'Bread for cafes'])).toEqual(['Shop and Bread for cafes', 'High or Medium priority'])
    expect(line({ noMilestone: false, statuses: ['TODO:To do'], agentIds: ['a1', 'a2'], attention: ['risk', 'blocked'] })).toEqual(['Only tasks with a milestone', 'To do', 'Given to Kernel or Ada', 'At risk or Blocked'])
    expect(line({}, ['A', 'B', 'C', 'D'])).toEqual(['A, B and 2 more'])
    expect(line({})).toEqual([])
  })
  it('take a value or leave it out', () => {
    expect(withTicked({ from: ['A'] }, 'from', 'B', true)).toEqual({ from: ['A', 'B'] })
    expect(withTicked({ statuses: ['x', 'y'] }, 'statuses', 'x', false)).toEqual({ statuses: ['y'] })
  })
})

describe('the Product filter @SC-2515', () => {
  it('offers the products cards name, keeps one chosen that none names any more, and says what is chosen', () => {
    const products = [{ id: 'shop', name: 'Shop', slug: 'shop' }, { id: 'checkout', name: 'Checkout', slug: 'checkout' }]
    const rows = filterRows({ statuses: [], agents: [], products }, { productIds: ['checkout', 'gone'] })
    expect(rows.find(r => r.key === 'productIds')?.choices.map(c => c.name)).toEqual(['Shop', 'Checkout', 'A product no card names'])
    expect(filtersSaid({ productIds: ['checkout'] }, rows, [])).toEqual(['For Checkout'])
    expect(filterRows({ statuses: [], agents: [], products: [] }, {}).map(r => r.label)).toEqual(['Status', 'Priority', 'Needs attention'])
  })
})
