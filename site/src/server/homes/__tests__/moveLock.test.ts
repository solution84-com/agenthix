import { afterEach, expect, it, vi } from 'vitest'
import { endsWork, EVERY_PROJECT, holdNewRuns, lockProject, projectLocks, whileKept } from '../moveLock'

const WAY = { from: 'agenthix-1', to: 'agenthix-2' }
afterEach(() => { vi.useRealTimers() })

const later = () => {
  let done!: () => void
  return { promise: new Promise<void>(resolve => { done = resolve }), done }
}

it('locks a project once nothing is asked of its files, and has what is asked meanwhile wait @SC-2638', async () => {
  const going = later()
  const first = whileKept('p1', 'location.read', () => going.promise)
  const locking = lockProject('p1', WAY, 5_000)
  const next = vi.fn(async () => 'read')
  const [waits, all, other, none] = [whileKept('p1', 'location.read', next), whileKept(EVERY_PROJECT, 'x', next), whileKept('p2', 'x', async () => 2), whileKept(null, 'x', async () => 3)]
  expect(await Promise.all([other, none])).toEqual([2, 3])
  expect(next).not.toHaveBeenCalled()
  going.done()
  await first
  const lock = await locking
  expect(lock).not.toBeNull()
  expect(next).not.toHaveBeenCalled()
  lock!.unlock()
  expect(await Promise.all([waits, all])).toEqual(['read', 'read'])
})

it('gives the lock up when something goes on too long, and refuses what waited too long for it @SC-2638', async () => {
  const going = later()
  const every = whileKept(EVERY_PROJECT, 'x', () => going.promise)
  expect(await lockProject('p1', WAY, 60)).toBeNull()
  going.done()
  await every
  const lock = await lockProject('p1', WAY, 60)
  await expect(whileKept('p1', 'x', async () => 1, 40)).rejects.toThrow('This project is locked since')
  lock!.unlock()
  expect(await whileKept('p1', 'x', async () => { throw new Error('its own') }).catch((e: Error) => e.message)).toBe('its own')
  ;(await lockProject('p1', WAY, 60))!.unlock()
})

it('holds back new runs alone @SC-2638', async () => {
  const release = holdNewRuns('p1')
  await expect(whileKept('p1', 'run.dispatch', async () => 1)).rejects.toThrow('being moved')
  await expect(whileKept('p1', 'workflow.run', async () => 1)).rejects.toThrow('being moved')
  expect(await whileKept('p1', 'location.read', async () => 1)).toBe(1)
  release()
  expect(await whileKept('p1', 'run.dispatch', async () => 1)).toBe(1)
})

it('says since when a project is locked, and how long that takes only while it is as usual', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-01T14:02:30Z') })
  const lock = await lockProject('p1', WAY, 60)
  const said = (project: string) => whileKept(project, 'x', async () => 1, 0).catch((e: Error) => e.message)
  expect(await said('p1')).toBe('This project is locked since 14:02 UTC while its files move to another machine. This usually takes a few minutes.')
  expect(await said(EVERY_PROJECT)).toBe('This needs the files of every project, and one is locked since 14:02 UTC while its files move to another machine. This usually takes a few minutes.')
  vi.setSystemTime(new Date('2026-12-01T14:13:00Z'))
  expect(await said('p1')).toBe('This project is locked since 14:02 UTC while its files move to another machine.')
  lock!.unlock()
  expect(await said('p1')).toBe(1)
})

it('tells the screens which projects are locked, and until when the work on one goes on', async () => {
  const until = Date.parse('2026-12-01T14:12:00Z')
  endsWork('p1', WAY, until)
  expect(projectLocks()).toEqual([{ project: 'p1', why: 'move', ...WAY, until: '2026-12-01T14:12:00.000Z' }])
  const lock = await lockProject('p1', WAY, 60)
  expect(projectLocks()).toEqual([{ project: 'p1', why: 'move', ...WAY, since: lock!.since }])
  lock!.unlock()
  endsWork('p1', WAY, null)
  expect(projectLocks()).toEqual([])
})
