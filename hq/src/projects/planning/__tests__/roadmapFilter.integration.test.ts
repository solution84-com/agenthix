/**
 * The roadmap's filters (roadmap.md RD5a to RD5c): what each leaves, what none of them changes, and that none tells a reader what
 * the field it asks of would be refused for (access.md A7, A14).
 */
import { describe, expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../../test/db')
  return { ...actual, prisma }
})

import { prisma } from '../../../test/db'
import { createAgent, createProject, createTeamSpace, joinProjectAs } from '../../../test/factories'
import { getReleasedMilestones, getRoadmap, type RoadmapArgs } from '../roadmapRead'
import { getTimelineRows } from '../timelineRows'
import { as, planWorld, refusal } from './planWorld'

async function world() {
  const w = await planWorld()
  const agent = await createAgent({ name: 'Kernel' })
  const day = await w.milestone(w.bakery.id, 'Opening day'), far = await w.milestone(w.ovens.id, 'Their day')
  const open = await w.epic(w.bakery.id, 'Open the shop', { milestoneId: day.id, planFinish: new Date('2027-05-04'), priority: 'HIGH' })
  const bread = await w.epic(w.bakery.id, 'Choose the bread', { milestoneId: day.id, state: 'DONE', assignedAgentId: agent.id })
  await w.task(w.bakery.id, 'Sweep', { milestoneId: day.id, priority: 'LOW' })
  const move = await w.epic(w.bakery.id, 'Move the ovens', { milestoneId: far.id })
  const second = await w.epic(w.bakery.id, 'Second shop', { state: 'BACKLOG' })
  const seen = async (args: RoadmapArgs, who: { id: string } = w.baker) => {
    const { groups } = await getRoadmap({ ...args, groupBy: 'date' }, as(who))
    const none = groups[0]?.none
    return [...(groups[0]?.sections ?? []).map(s => [s.milestone.name, s.cards.map(c => c.title), s.hidden]), ...(none ? [['-', none.cards.map(c => c.title), none.hidden]] : [])]
  }
  return { ...w, agent, day, far, open, bread, move, second, seen }
}
const ALL = [['Opening day', ['Open the shop', 'Choose the bread'], 0], ['Their day', ['Move the ovens'], 0], ['-', ['Second shop'], 0]]

describe('Milestones from @SC-2471', () => {
  it('starts on all, and chooses milestones by project, and those out of sight as one; nothing chosen is all', async () => {
    const w = await world()
    for (const from of [undefined, []]) expect(await w.seen({ from })).toEqual(ALL)
    expect(await w.seen({ from: ['BAKE'] })).toEqual([ALL[0], ALL[2]])
    expect(await w.seen({ from: ['unseen'] })).toEqual([ALL[1]])
    expect(await w.seen({ from: ['BAKE', 'unseen'] })).toEqual(ALL)
    expect(await w.seen({ from: ['NOBODY'] })).toEqual([])
    const one = await getRoadmap({ projectId: w.bakery.id, from: ['unseen'] }, as(w.baker))
    expect(one.groups.map(g => [g.kind, g.sections.length])).toEqual([['others', 1]])
  })
  it('leaves No milestone out when asked, of every project or of those chosen, and nothing else', async () => {
    const w = await world()
    expect(await w.seen({ noMilestone: false })).toEqual([ALL[0], ALL[1]])
    expect(await w.seen({ from: ['BAKE'], noMilestone: false })).toEqual([ALL[0]])
    expect(await w.seen({ noMilestone: true })).toEqual(ALL)
  })
  it("answers a project's key they can't see as one that is nobody's, and offers none of it", async () => {
    const w = await world()
    const ask = (from: string[]) => Promise.all([getRoadmap({ from }, as(w.baker)), getReleasedMilestones({ from }, as(w.baker))])
    expect(await ask(['OVEN'])).toEqual(await ask(['NOBODY']))
    expect(await ask(['OVEN', 'BAKE'])).toEqual(await ask(['BAKE']))
    const one = await getRoadmap({ projectId: w.bakery.id, from: ['OVEN'] }, as(w.baker))
    expect(one.options.from!.map(p => p.key)).toEqual(['BAKE'])
    expect(JSON.stringify(one)).not.toMatch(/OVEN|Ovens/)
    expect((await getRoadmap({ projectId: w.bakery.id }, as(w.owner))).options.from!.map(p => p.key)).toEqual(['BAKE', 'OVEN'])
  })
})

describe('a space in Milestones from @SC-2479', () => {
  const spaced = async () => {
    const w = await world()
    const [shops, kitchens] = [await createTeamSpace({ key: 'shops', name: 'Shops' }), await createTeamSpace({ key: 'kitchens', name: 'Kitchens' })]
    await prisma.project.update({ where: { id: w.bakery.id }, data: { spaceId: shops.id } })
    await prisma.project.updateMany({ where: { id: { in: [w.ovens.id, w.vans.id] } }, data: { spaceId: kitchens.id } })
    return { ...w, shops, kitchens }
  }
  /** Every read that takes it. */
  const ask = (w: Awaited<ReturnType<typeof spaced>>, from: string[], who: { id: string }) => Promise.all([
    getRoadmap({ from }, as(who)), getRoadmap({ from, groupBy: 'date', dates: true }, as(who)), getReleasedMilestones({ from }, as(who)), getTimelineRows({ none: true, from }, as(who)), getRoadmap({ from, projectId: w.bakery.id }, as(who)),
  ])

  it('is all its projects they see, with one put in it later, beside projects of other spaces', async () => {
    const w = await spaced()
    expect(await ask(w, ['space:shops'], w.baker)).toEqual(await ask(w, ['BAKE'], w.baker))
    expect(await ask(w, ['space:kitchens'], w.owner)).toEqual(await ask(w, ['OVEN', 'VAN'], w.owner))
    expect(await ask(w, ['space:kitchens', 'BAKE'], w.owner)).toEqual(await ask(w, ['OVEN', 'VAN', 'BAKE'], w.owner))
    const later = await createProject({ name: 'Second bakery', key: 'SECOND', accessLevel: 'PRIVATE', spaceId: w.shops.id })
    await joinProjectAs(later.id, w.baker.id, 'VIEWER')
    await w.milestone(later.id, 'Doors open')
    expect((await w.seen({ from: ['space:shops'] })).map(s => s[0])).toEqual(['Opening day', 'Doors open', '-'])
  })
  it("answers one whose projects they can't see as one that is nobody's, and never brings in a project of it they can't @AS7", async () => {
    const w = await spaced()
    expect(await ask(w, ['space:kitchens'], w.baker)).toEqual(await ask(w, ['space:nobodys'], w.baker))
    await prisma.project.update({ where: { id: w.ovens.id }, data: { spaceId: w.shops.id } })
    const both = await ask(w, ['space:shops'], w.baker)
    expect(both).toEqual(await ask(w, ['BAKE'], w.baker))
    expect(JSON.stringify(both)).not.toMatch(/OVEN|Ovens|Their day/)
  })
  it("Your space is the reader's own alone, and another person's by its key is nobody's", async () => {
    const w = await spaced()
    const own = await createProject({ name: 'My own', key: 'MINE', personalOwnerId: w.baker.id })
    await w.epic(own.id, 'Learn to proof')
    expect(await ask(w, ['yours'], w.baker)).toEqual(await ask(w, ['MINE'], w.baker))
    expect((await w.seen({ from: ['yours'] })).map(s => s[1])).toEqual([['Learn to proof']])
    for (const from of ['yours', `space:person-${w.baker.id}`]) expect(await ask(w, [from], w.owner)).toEqual(await ask(w, ['NOBODY'], w.owner))
  })
})

describe('the filters of cards @SC-2471', () => {
  it('leave what matches, say how many they leave out, and change no total and not the ungrouped tasks', async () => {
    const w = await world()
    const left = async (args: RoadmapArgs, who?: { id: string }) => (await w.seen(args, who)).map(s => s[1])
    expect(await w.seen({ statuses: ['TODO:To do'] })).toEqual([['Opening day', ['Open the shop'], 1], ['Their day', ['Move the ovens'], 0], ['-', [], 1]])
    expect(await left({ priorities: ['HIGH'] })).toEqual([['Open the shop'], [], []])
    expect(await left({ attention: ['risk'] })).toEqual([['Open the shop'], [], []])
    expect(await left({ priorities: ['HIGH'], statuses: ['DONE:Done'] })).toEqual([[], [], []])
    const said = async (args: RoadmapArgs) => (await getRoadmap({ ...args, groupBy: 'date' }, as(w.baker))).groups[0]!.sections.map(s => [s.total, s.ungrouped, s.unseen])
    for (const args of [{ priorities: ['HIGH' as const] }, { statuses: ['TODO:To do', 'DONE:Done'], attention: ['risk' as const, 'blocked' as const] }]) expect(await said(args)).toEqual(await said({}))
  })
  it('take several values: any of them within one, all of them across, and none chosen is no filter @SC-2479', async () => {
    const w = await world()
    const shown = async (args: RoadmapArgs, who?: { id: string }) => (await w.seen(args, who)).flatMap(s => s[1])
    expect(await shown({ statuses: ['TODO:To do', 'BACKLOG:Backlog'] })).toEqual(['Open the shop', 'Move the ovens', 'Second shop'])
    expect(await shown({ statuses: ['TODO:To do', 'BACKLOG:Backlog'], priorities: ['HIGH', 'LOW'] })).toEqual(['Open the shop'])
    expect(await shown({ statuses: [], agentIds: [], priorities: [], attention: [] })).toEqual(['Open the shop', 'Choose the bread', 'Move the ovens', 'Second shop'])
    const other = await createAgent({ name: 'Ada' })
    await prisma.task.update({ where: { id: w.second.id }, data: { assignedAgentId: other.id } })
    expect(await shown({ agentIds: [w.agent.id, other.id] }, w.owner)).toEqual(['Choose the bread', 'Second shop'])
    expect(await shown({ agentIds: [w.agent.id, 'nobody'] }, w.owner)).toEqual(['Choose the bread'])
  })
  it('Needs attention is At risk or Blocked: both chosen show what is either @SC-2479', async () => {
    const w = await world()
    await w.block(w.second, w.move)
    const shown = async (attention: RoadmapArgs['attention']) => (await w.seen({ attention })).flatMap(s => s[1])
    expect(await shown(['risk'])).toEqual(['Open the shop'])
    expect(await shown(['blocked'])).toEqual(['Second shop'])
    expect(await shown(['risk', 'blocked'])).toEqual(['Open the shop', 'Second shop'])
  })
  it('keep a status whose name has a comma in it whole @SC-2479', async () => {
    const w = await world()
    const type = await prisma.taskType.findFirstOrThrow({ where: { projectId: w.bakery.id, kind: 'EPIC' } })
    const column = await prisma.typeColumn.create({ data: { typeId: type.id, name: 'With legal, waiting', state: 'IN_PROGRESS', order: 9 } })
    await prisma.task.update({ where: { id: w.second.id }, data: { state: 'IN_PROGRESS', columnId: column.id } })
    expect((await w.seen({ statuses: ['IN_PROGRESS:With legal, waiting'] })).flatMap(s => s[1])).toEqual(['Second shop'])
  })
  it('refuse what they do not read, and more than a person would choose', async () => {
    const w = await world()
    const many = (one: string) => Array.from({ length: 101 }, () => one)
    for (const args of [
      { statuses: ['Nope'] }, { statuses: 'TODO:To do' }, { priorities: ['URGENT'] }, { attention: ['late'] }, { attention: true }, { agentIds: ['no such;'] }, { agentIds: [null] }, { from: 'BAKE' }, { from: [1] },
      { noMilestone: 'no' }, { from: many('BAKE') }, { statuses: many('TODO:To do') }, { agentIds: many('a1') }, { priorities: many('HIGH') }, { from: ['space:'.padEnd(65, 'a')] },
    ]) {
      expect((await refusal(getRoadmap(args as never, as(w.baker))))?.[0], JSON.stringify(args).slice(0, 80)).toBe(400)
    }
  })
  it('offer the statuses there are, and stay the same whatever is chosen', async () => {
    const w = await world()
    const statuses = (await getRoadmap({}, as(w.baker))).options.statuses
    expect(statuses).toEqual([{ id: 'BACKLOG:Backlog', name: 'Backlog', state: 'BACKLOG' }, { id: 'TODO:To do', name: 'To do', state: 'TODO' }, { id: 'DONE:Done', name: 'Done', state: 'DONE' }])
    expect((await getRoadmap({ statuses: ['DONE:Done'] }, as(w.baker))).options.statuses).toEqual(statuses)
  })
})

describe('what was just made @SC-2470', () => {
  it('stays in sight though the filters would hide it: a card, its milestone, one with none, and a milestone of its own', async () => {
    const w = await world()
    await w.milestone(w.vans.id, 'Not theirs')
    const empty = await w.milestone(w.bakery.id, 'Just made')
    expect(await w.seen({ priorities: ['HIGH'], keep: [w.bread.id, w.second.id] })).toEqual([['Opening day', ['Open the shop', 'Choose the bread'], 0], ['Their day', [], 1], ['Just made', [], 0], ['-', ['Second shop'], 0]])
    expect(await w.seen({ from: ['unseen'], keep: [w.bread.id, w.second.id] })).toEqual([['Opening day', ['Open the shop', 'Choose the bread'], 0], ['Their day', ['Move the ovens'], 0], ['-', ['Second shop'], 0]])
    expect(await w.seen({ from: ['NOBODY'], noMilestone: false, keep: [empty.id] })).toEqual([['Just made', [], 0]])
  })
  it("adds nothing they can't see, and answers an id of it as one that is nobody's @AS7", async () => {
    const w = await world()
    const theirs = await w.epic(w.ovens.id, 'Secret oven', { milestoneId: w.far.id }), loose = await w.epic(w.ovens.id, 'Secret plan'), away = await w.milestone(w.vans.id, 'Secret round')
    const ask = (keep: string[], more: RoadmapArgs = {}) => getRoadmap({ ...more, keep }, as(w.baker))
    for (const more of [{}, { from: ['NOBODY'] }, { from: ['BAKE'] }, { priorities: ['HIGH' as const] }]) {
      const none = await ask(['nobody'], more)
      for (const id of [theirs.id, loose.id, away.id]) expect(await ask([id], more)).toEqual(none)
    }
    expect((await refusal(ask(Array.from({ length: 101 }, (_, n) => `t${n}`))))?.[0]).toBe(400)
  })
})

describe('what a filter may not tell @AS7 @SC-2471', () => {
  it('an agent is offered and asked of only where the reader sees the work; elsewhere every agent answers as one that is nobody', async () => {
    const w = await world()
    const ask = (agentId: string, who: { id: string }) => getRoadmap({ agentIds: [agentId] }, as(who))
    expect((await getRoadmap({}, as(w.owner))).options.agents).toEqual([{ id: w.agent.id, name: 'Kernel' }])
    expect(await w.seen({ agentIds: [w.agent.id] }, w.owner)).toContainEqual(['Opening day', ['Choose the bread'], 1])
    expect((await getRoadmap({}, as(w.baker))).options.agents).toEqual([])
    expect(await ask(w.agent.id, w.baker)).toEqual(await ask('nobody', w.baker))
    await joinProjectAs(w.bakery.id, w.outsider.id, 'VIEWER')
    expect(await ask(w.agent.id, w.outsider)).toEqual(await ask('nobody', w.outsider))
  })

  it('Blocked: a card that waits, by itself or by something in it, for what is outside it and not done', async () => {
    const w = await world()
    const blocked = async (who?: { id: string }) => (await w.seen({ attention: ['blocked'] }, who)).flatMap(s => s[1])
    const loaf = await w.task(w.bakery.id, 'Order flour', { parentId: w.open.id }), tin = await w.task(w.bakery.id, 'Buy tins', { parentId: w.open.id })
    await w.block(loaf, tin)
    expect(await blocked()).toEqual([])
    await w.block(loaf, w.second)
    expect(await blocked()).toEqual(['Open the shop'])
    await prisma.task.update({ where: { id: w.second.id }, data: { state: 'DONE' } })
    expect(await blocked()).toEqual([])
  })

  it("Blocked says nothing of a task they can't see: not whether it is done or put away, nor what one of theirs out of sight waits for", async () => {
    const w = await world()
    const oven = await w.task(w.ovens.id, 'Secret oven'), hidden = await w.task(w.ovens.id, 'Secret brick', { parentId: w.open.id })
    await w.block(w.second, oven)
    await w.block(hidden, w.move)
    const ask = () => getRoadmap({ attention: ['blocked'] }, as(w.baker))
    const before = await ask()
    expect(before.groups.flatMap(g => [...g.sections.flatMap(s => s.cards), ...(g.none?.cards ?? [])]).map(c => c.title)).toEqual(['Second shop'])
    for (const data of [{ state: 'IN_PROGRESS' as const }, { state: 'DONE' as const }, { state: 'TODO' as const, archived: true }]) {
      await prisma.task.update({ where: { id: oven.id }, data })
      expect(await ask()).toEqual(before)
    }
  })
})
