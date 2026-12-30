/** When a Computer nobody uses is released: never before its people had ten minutes to keep it. Against Postgres. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { prisma } from '../../test/db'
import { createProject, createUser } from '../../test/factories'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})

import { keepComputer } from '../line'
import { computerSettings } from '../settings'
import { shownComputers } from '../shown'
import { computersPass, type SiteAsk } from '../turns'

const MINUTE = 60_000
let id: string
let asker: string
const site: SiteAsk = {
  online: () => true,
  start: async () => ({ started: false, why: 'full' }),
  list: async () => [{ computerId: id, state: 'running', machine: 'agenthix-1' }],
  save: async () => ({ saved: false, branches: [], why: 'no' }),
  end: async () => {},
}
const row = () => prisma.computer.findUniqueOrThrow({ where: { id } })
const after = async (minutes: number) => {
  vi.setSystemTime(Date.now() + minutes * MINUTE)
  await computersPass(site)
  return (await row()).state
}
const warned = async () => (await prisma.notification.findMany({ where: { type: 'computer_released_soon', status: { in: ['unread', 'read'] } } })).map(n => n.userId)
const releasedAt = async () => (await shownComputers([await row()], await computerSettings()))[0]!.releasedAt?.getTime()

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] })
  await prisma.org.create({ data: { name: 'Org', computersOn: true, computersIdleMinutes: 24 * 60 } })
  const project = await createProject({ name: 'Shop' })
  asker = (await createUser()).id
  id = (await prisma.computer.create({
    data: { projectId: project.id, executionSiteId: project.executionSiteId!, askedForUserId: asker, state: 'RUNNING', secretHash: 'x', startedAt: new Date(), lastUsedAt: new Date() },
  })).id
})
afterEach(() => { vi.useRealTimers() })

describe('a Computer nobody uses @SC-2649', () => {
  it('is warned of, not released, when the time it may stay unused is shortened below how long it has been', async () => {
    expect(await after(5 * 60)).toBe('RUNNING')
    await prisma.org.updateMany({ data: { computersIdleMinutes: 60 } })
    expect(await after(0)).toBe('RUNNING')
    expect(await warned()).toEqual([asker])
    expect(await releasedAt()).toBe(Date.now() + 10 * MINUTE)
    expect(await after(9)).toBe('RUNNING')
    expect(await after(1)).toBe('ENDING')
    expect((await row()).endedWhy).toBe('idle')
  })

  it('has the ten minutes again once the time was made longer and shortened a second time', async () => {
    await prisma.org.updateMany({ data: { computersIdleMinutes: 60 } })
    expect(await after(51)).toBe('RUNNING')
    await prisma.org.updateMany({ data: { computersIdleMinutes: 24 * 60 } })
    expect(await after(60)).toBe('RUNNING')
    await prisma.org.updateMany({ data: { computersIdleMinutes: 60 } })
    expect(await after(0)).toBe('RUNNING')
    expect(await after(10)).toBe('ENDING')
  })

  it('is released after them too where there is nobody to tell', async () => {
    await prisma.computer.update({ where: { id }, data: { askedForUserId: '' } })
    expect(await after(24 * 60 + 5)).toBe('RUNNING')
    expect(await after(10)).toBe('ENDING')
  })

  it('is warned of again the next time, though the first warning was dismissed', async () => {
    await after(24 * 60 - 5)
    await prisma.notification.updateMany({ data: { status: 'dismissed' } })
    await after(1)
    expect(await warned()).toEqual([])
    await keepComputer(id)
    await after(24 * 60 - 5)
    expect(await warned()).toEqual([asker])
  })
})
