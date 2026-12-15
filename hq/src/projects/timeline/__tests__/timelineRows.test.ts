import { describe, it, expect } from 'vitest'
import { buildRows, agendaGroups, todayUtc } from '@agenthix/ui/timeline'
import { data, epic, task, NOW } from './fixtures'

const none = new Set<string>()
const opts = (show: 'tasks' | 'parents' | 'milestones', extra = {}) => ({ show, hiddenLaneIds: none, foldedLaneIds: none, ...extra })
const kinds = (rows: ReturnType<typeof buildRows>) => rows.map(r => r.kind)

describe('what each Show puts on the timeline @SC-566', () => {
  const e1 = epic({ id: 'e1', title: 'Pricing page', milestoneId: 'm1', span: { start: '2026-10-05', finish: '2026-10-20', fromTasks: true } })
  const inEpic = task({ id: 'a', title: 'Table', parent: { id: 'e1' }, planStart: '2026-10-06', planFinish: '2026-10-07' })
  const loose = task({ id: 'b', title: 'Loose', planStart: '2026-10-01', planFinish: '2026-10-02' })
  const SPRINTS = [{ id: 's1', number: 12, label: 'Sprint 12', startDate: '2026-10-05', finishDate: '2026-10-18', finishedAt: null }]
  const lane = (id: string, name: string) => ({ id, name, kind: 'CUSTOM', backlogCount: 0 })
  const d = data({
    lanes: [lane('b1', 'Task'), lane('b2', 'Bug')], sprints: SPRINTS, tasks: [inEpic, loose], parents: [e1],
    milestones: [{ id: 'm1', name: 'Self-serve live', date: '2026-11-30', taskIds: ['e1'] }],
  })

  // An initiative over an epic over a task and a contract, each type with a lane; and a task under nothing.
  const at = (day: string) => ({ planStart: `2026-10-${day}`, planFinish: `2026-10-${day}` })
  const top = epic({ id: 'top', title: 'Top', laneId: 'ini', ...at('05') })
  const mid = epic({ id: 'mid', title: 'Mid', laneId: 'epic', parent: { id: 'top' }, ...at('06') })
  const nested = data({
    lanes: [lane('task', 'Task'), lane('epic', 'Epic'), lane('ini', 'Initiative'), lane('con', 'Contract')], parents: [mid, top],
    tasks: [
      task({ id: 'low', laneId: 'task', parent: { id: 'mid' }, ...at('07') }), task({ id: 'deal', laneId: 'con', parent: { id: 'mid' }, ...at('08') }),
      task({ id: 'alone', laneId: 'task', ...at('09') }), task({ id: 'far', laneId: 'task', parent: {}, ...at('10') }),
    ],
  })
  /** Each lane with what stands in it, as "name>depth", a closed parent with ▸ and an open one with ▾. */
  const drawn = (rows: ReturnType<typeof buildRows>) => rows.map(r =>
    r.kind === 'lane' ? `${r.lane.name}:` : r.kind === 'empty' ? `(${r.label})`
      : r.kind === 'parent' ? `${r.parent.id}${r.open === null ? '' : r.open ? '▾' : '▸'}${r.depth || ''}` : r.kind === 'task' ? `${r.task.id}${r.depth || ''}` : r.kind)

  it('the project’s sprints stand once, over every lane', () => {
    expect(kinds(buildRows(d, opts('tasks')))).toEqual(['sprints', 'lane', 'parent', 'task', 'task', 'lane', 'empty'])
    expect(kinds(buildRows(d, opts('parents', { hiddenLaneIds: new Set(['b1']) })))).toEqual(['sprints', 'lane', 'empty'])
  })

  it('Tasks: each in its own type’s lane, but under its parent wherever that stands, and once', () => {
    expect(drawn(buildRows(nested, opts('tasks')))).toEqual([
      'Task:', 'alone', 'far', 'Epic:', '(All under their parents.)', 'Initiative:', 'top▾', 'mid▾1', 'low2', 'deal2', 'Contract:', '(All under their parents.)',
    ])
    // Closed, a parent's subtasks go, and one with subtasks of its own is back in its lane.
    expect(drawn(buildRows(nested, opts('tasks', { toggledParentIds: new Set(['top']) })))).toEqual([
      'Task:', 'alone', 'far', 'Epic:', 'mid▾', 'low1', 'deal1', 'Initiative:', 'top▸', 'Contract:', '(All under their parents.)',
    ])
  })

  it('Parents: each lane has its own type’s, closed; opened, its subtasks stand under it there, whatever their types', () => {
    expect(drawn(buildRows(nested, opts('parents')))).toEqual(['Task:', '(None here has subtasks.)', 'Epic:', 'mid▸', 'Initiative:', 'top▸', 'Contract:', '(None here has subtasks.)'])
    expect(drawn(buildRows(nested, opts('parents', { toggledParentIds: new Set(['top', 'mid']) })))).toEqual([
      'Task:', '(None here has subtasks.)', 'Epic:', '(All under their parents.)', 'Initiative:', 'top▾', 'mid▾1', 'low2', 'deal2', 'Contract:', '(None here has subtasks.)',
    ])
  })

  it('a row says its type only where the lane is another’s', () => {
    const typed = buildRows(nested, opts('tasks')).flatMap(r => (r.kind === 'parent' ? [[r.parent.id, r.typed]] : r.kind === 'task' ? [[r.task.id, r.typed]] : []))
    expect(Object.fromEntries(typed)).toEqual({ alone: false, far: false, top: false, mid: true, low: true, deal: true })
  })

  it('a type the person hides is drawn nowhere, and what was under it stands in its own lane', () => {
    expect(drawn(buildRows(nested, opts('tasks', { hiddenLaneIds: new Set(['epic', 'con']) })))).toEqual(['Task:', 'low', 'alone', 'far', 'Initiative:', 'top'])
  })

  it('a lane in the range of nothing keeps its line', () => {
    expect(drawn(buildRows(data({ lanes: [lane('b1', 'Task')] }), opts('tasks')))).toEqual(['Task:', '(Nothing here in this range.)'])
    expect(drawn(buildRows(data({ lanes: [] }), opts('tasks')))).toEqual(['(Nothing is planned yet.)'])
  })

  it('Milestones: each milestone with what is due for it, with subtasks or none, and no lanes', () => {
    expect(kinds(buildRows(d, opts('milestones')))).toEqual(['milestone', 'parent'])
    const both = data({ ...d, milestones: [{ ...d.milestones[0]!, taskIds: ['e1', 'b'] }] })
    expect(kinds(buildRows(both, opts('milestones')))).toEqual(['milestone', 'parent', 'task'])
  })

  it('Milestones: a parent under no milestone in view is listed apart', () => {
    const stray = epic({ id: 'e2', title: 'Stray' })
    expect(kinds(buildRows(data({ parents: [e1, stray], milestones: d.milestones }), opts('milestones')))).toEqual(['milestone', 'parent', 'heading', 'parent'])
  })

  it('leaves out a lane the person chose to hide, and the rows of a folded one', () => {
    expect(kinds(buildRows(d, opts('tasks', { hiddenLaneIds: new Set(['b2']) })))).toEqual(['sprints', 'lane', 'parent', 'task', 'task'])
    expect(kinds(buildRows(d, opts('tasks', { foldedLaneIds: new Set(['b1']) })))).toEqual(['sprints', 'lane', 'lane', 'empty'])
  })

  it('has no lane header when asked for none', () => {
    expect(kinds(buildRows(data({ tasks: [loose] }), opts('tasks', { laneHeaders: false })))).toEqual(['task'])
  })
})

describe('the agenda @SC-569', () => {
  const today = todayUtc(NOW)

  it('sorts tasks into this week, next week and later, each with its date', () => {
    const groups = agendaGroups(data({
      tasks: [
        task({ title: 'Late', planStart: '2026-11-02', planFinish: '2026-11-03' }),
        task({ title: 'Now', planStart: '2026-10-07', planFinish: '2026-10-09' }),
        task({ title: 'Next', planStart: '2026-10-13', planFinish: '2026-10-13' }),
        task({ title: 'Timed', startAt: '2026-10-09T09:00:00Z' }),
      ],
    }), today)
    expect(groups.map(g => [g.label, g.lines.map(l => l.task.title)])).toEqual([
      ['This week', ['Now', 'Timed']], ['Next week', ['Next']], ['Later', ['Late']],
    ])
    expect(groups[0]!.lines[0]!.date).toBe('Wed 7 Oct – Fri 9 Oct')
    expect(groups[1]!.lines[0]!.date).toBe('Tue 13 Oct')
  })

  it('keeps a plan still running in this week, leaves out one that is over, and leaves out undated tasks', () => {
    const groups = agendaGroups(data({
      tasks: [
        task({ title: 'Running', planStart: '2026-09-20', planFinish: '2026-10-12' }),
        task({ title: 'Over', planStart: '2026-09-20', planFinish: '2026-09-30' }),
        task({ title: 'Undated' }),
      ],
    }), today)
    expect(groups.flatMap(g => g.lines.map(l => l.task.title))).toEqual(['Running'])
  })

  it('has what has subtasks, by its own dates and never by theirs', () => {
    const own = epic({ id: 'e1', title: 'Pricing page', planStart: '2026-10-06', planFinish: '2026-10-07' })
    const spans = epic({ id: 'e2', title: 'Only its subtasks are dated', span: { start: '2026-10-05', finish: '2026-10-20', fromTasks: true } })
    expect(agendaGroups(data({ parents: [own, spans] }), today).flatMap(g => g.lines.map(l => l.task.title))).toEqual(['Pricing page'])
  })
})
