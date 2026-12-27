/** What Now, Next, the counts and the tasks that need someone say. */
import { describe, expect, it } from 'vitest'
import { agentsDoing } from '../components/agentsDoing'
import { needWords } from '../components/needWords'
import { doingWords, lateCard, needCard, runningCard, weekCard, whoHas } from '../components/workWords'
import type { NeedRow } from '../needs'
import type { WorkRow } from '../workTypes'

const NOW = new Date(2030, 0, 10, 12)
const agent = { id: 'a', name: 'Wren', handle: 'wren', avatarUrl: null }
const project = { id: 'p', key: 'WEB', name: 'Web' }
const since = new Date(NOW.getTime() - 20 * 60_000)
const row = (more: Partial<WorkRow> = {}): WorkRow => ({
  id: 't', key: 'WEB-1', title: 'Book it', project, parentId: null, state: 'IN_PROGRESS', due: null, lateDays: 0, atRisk: null, owner: { you: false, userId: 's', name: 'Sam', avatarUrl: null }, agent: null, connected: null, doing: null,
  lastHeard: null, mine: false, whose: 'Sam', waitsFor: null, subtasks: null, quietDays: null, notInSprint: false, beneath: [], ...more,
})

describe('the counts say something useful at zero too @SC-2654', () => {
  const none = { running: 0, waiting: 0, late: 0, latestBy: 0, dueThisWeek: 0, dueToday: 0 }
  it.each([
    [needCard(0, 0), 'Nothing waits for you'], [needCard(1, 1), 'It holds up work'], [needCard(3, 0), 'None holds up work'], [needCard(3, 1), '1 holds up work'], [needCard(3, 2), '2 hold up work'],
    [runningCard(none), 'No agent is at work'], [runningCard(none, true), 'None where you work'], [runningCard({ ...none, waiting: 2 }), '2 in line'], [lateCard(none), 'Everything’s on time'], [lateCard({ ...none, late: 1, latestBy: 1 }), 'By 1 day'],
    [lateCard({ ...none, late: 4, latestBy: 9 }), 'The oldest by 9 days'], [weekCard(none), 'Nothing more by Sunday'], [weekCard({ ...none, dueThisWeek: 2, dueToday: 1 }), '1 today'],
  ])('%o', (card, detail) => expect(card.detail).toBe(detail))
})

describe('who has a task and what is happening to it @SC-2654', () => {
  it('names the agent that does it, or else its owner', () => {
    expect([whoHas(row({ agent })), whoHas(row()), whoHas(row({ owner: { you: true, userId: 'u', name: 'Olive', avatarUrl: null } }))]).toEqual(['Wren', 'Sam', 'You'])
  })
  it('says whom it needs, and that nothing has happened for days', () => {
    expect(doingWords(row({ doing: 'needsYou', mine: true }), NOW)).toBe('Needs you')
    // Its own person, not the task's owner.
    expect(doingWords(row({ doing: 'needsYou', whose: 'Priya' }), NOW)).toBe('Needs Priya')
    expect(doingWords(row({ doing: 'needsYou' }), NOW)).toBe('Needs Sam')
    expect(doingWords(row({ quietDays: 4 }), NOW)).toBe('Nothing for 4 days')
    expect(doingWords(row({ state: 'DONE' }), NOW)).toBe('Done today')
    expect(doingWords(row(), NOW)).toBeNull()
  })
  it('says what each agent is doing, beneath an epic too', () => {
    const says = agentsDoing([row({ beneath: [row({ id: 'b', title: 'Part', agent, doing: 'running' })] }), row({ id: 'c', title: 'Other', agent: { ...agent, id: 'b' }, doing: 'waiting' })])
    expect([says('a'), says('b'), says('c')]).toEqual(['Running Part', 'In line to run Other', 'Free'])
  })
})

describe('why a task needs someone @SC-2441 @SC-2654', () => {
  const task = { id: 't', key: 'WEB-4', title: 'Book the photographer' }
  const base = { task, project, mine: true, mayDismiss: false, whose: 'Olive' }
  const says = (n: NeedRow) => { const { pill, why } = needWords(n, NOW); return [pill, why] }
  it.each<[NeedRow, string, string]>([
    [{ ...base, kind: 'asks', ask: 'approval', agent, since, why: null }, 'Blocks work', 'Wren asks for your okay · 20 minutes ago'],
    [{ ...base, mine: false, kind: 'asks', ask: 'approval', agent, since, why: null }, 'Blocks work', 'Wren asks for Olive’s okay · 20 minutes ago'],
    [{ ...base, kind: 'asks', ask: 'answer', agent, since, why: null }, 'Blocks work', 'Wren asked you something · 20 minutes ago'],
    [{ ...base, kind: 'limit', agent, since, why: 'stopped after 30 minutes.' }, 'Stopped', 'Stopped after 30 minutes · 20 minutes ago'],
    [{ ...base, mine: false, kind: 'failed', agent, since, why: null }, 'Failed', 'Wren’s run failed · for Olive · 20 minutes ago'],
    [{ ...base, kind: 'reported', agentName: 'Codex', since, where: 'Olive’s laptop', link: null }, 'Waiting', 'Codex needs you · Olive’s laptop · 20 minutes ago'],
    [{ ...base, mine: false, kind: 'reported', agentName: 'Codex', since, where: null, link: null }, 'Waiting', 'Codex needs Olive · 20 minutes ago'],
    [{ ...base, kind: 'noAgent' }, 'Couldn’t start', 'It has no agent'],
    [{ ...base, kind: 'held', agent, changedBy: 'Leader', since }, 'Waiting', 'Leader changed what it says · 20 minutes ago'],
    [{ ...base, kind: 'held', agent, changedBy: null, since }, 'Waiting', 'You own it now, and haven’t read it · 20 minutes ago'],
    [{ ...base, kind: 'lostAccess', agent, person: { userId: 'g', name: 'Grower' }, worksHere: false }, 'Waiting', 'Grower can no longer work in this project'],
  ])('%o', (n, pill, why) => expect(says(n)).toEqual([pill, why]))
})
