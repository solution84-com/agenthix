import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const there = new Set<string>()
vi.mock('../containers', () => ({ containers: () => ({
  list: () => Promise.resolve([...there].map(name => ({ name, labels: {} }))),
  remove: (name: string) => Promise.resolve(there.delete(name) ? 'removed' : 'absent'),
}) }))
const { ContainerLifecycle } = await import('../containerLifecycle')

beforeEach(() => { vi.useFakeTimers(); there.clear(); for (const name of ['idle', 'fresh', 'working']) there.add(name) })
afterEach(() => { vi.useRealTimers() })

it('while a container waits for room, removes those idle for a minute, never one that works, and stops when the wait ends @SC-2634', async () => {
  const now = Date.now()
  const lifecycle = new ContainerLifecycle(new Map([
    ['idle', { activeRuns: 0, lastActivity: now - 120_000 }],
    ['fresh', { activeRuns: 0, lastActivity: now }],
    ['working', { activeRuns: 1, lastActivity: now - 120_000 }],
  ]))
  const said: boolean[] = []
  const room = lifecycle.makeRoom(w => said.push(w))
  await vi.advanceTimersByTimeAsync(120_000)
  expect([...there]).toEqual(['idle', 'fresh', 'working'])

  room.waiting(true)
  await vi.advanceTimersByTimeAsync(0)
  expect([...there]).toEqual(['working'])
  there.add('idle')
  room.waiting(false)
  room.done()
  await vi.advanceTimersByTimeAsync(600_000)
  expect([...there]).toEqual(['working', 'idle'])
  expect(said).toEqual([true, false])
})
