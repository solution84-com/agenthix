/** Choosing a task's owner as it is made (Home and Questions spec, O4, O7), against the real test database. */
import { expect, it, vi } from 'vitest'

vi.mock('wasp/server', async () => {
  const actual = await vi.importActual<object>('wasp/server')
  const { prisma } = await import('../../test/db')
  return { ...actual, prisma }
})
vi.mock('../../server/dashboard/debouncedPush', () => import('../../test/fakes/debouncedPush'))
vi.mock('../../agents/dispatchService', () => import('../../test/fakes/dispatchService'))
vi.mock('../../server/socket', () => ({ emitTaskUpdated: vi.fn() }))

import { prisma } from '../../test/db'
import { createProject, createUser, joinProjectAs } from '../../test/factories'
import { createTask } from '../actions'

it('is whoever makes it, or somebody they name who works there and has yet to read it @SC-2661', async () => {
  const [me, other, viewer, planner] = await Promise.all([createUser(), createUser(), createUser(), createUser()])
  const project = await createProject()
  for (const [u, role] of [[me, 'MEMBER'], [other, 'MEMBER'], [viewer, 'VIEWER'], [planner, 'PLANNER']] as const) await joinProjectAs(project.id, u.id, role)
  const make = (ownerUserId?: string, by = me) => createTask({ projectId: project.id, title: 'T', ...(ownerUserId ? { ownerUserId } : {}) } as never, { user: by } as never)
  const ownerOf = async (t: { id: string }) => prisma.task.findUniqueOrThrow({ where: { id: t.id }, select: { onBehalfOfUserId: true, ownerUnread: true } })

  expect(await ownerOf(await make())).toEqual({ onBehalfOfUserId: me.id, ownerUnread: false })
  expect(await ownerOf(await make(other.id))).toEqual({ onBehalfOfUserId: other.id, ownerUnread: true })
  await expect(make(viewer.id)).rejects.toMatchObject({ statusCode: 400 })
  await expect(make(other.id, planner)).rejects.toMatchObject({ statusCode: 403 })
  expect(await prisma.task.count()).toBe(2)
})
